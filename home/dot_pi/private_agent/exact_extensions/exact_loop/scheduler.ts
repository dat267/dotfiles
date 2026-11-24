/**
 * scheduler.ts — the job store and the timers.
 *
 * One list of jobs per session. Each has an id, a cron expression, the prompt
 * it re-runs, a recurring flag, an optional durable flag (written to
 * `.claude/scheduled_tasks.json` so it survives restarts), a createdAt, and the
 * last time it fired. Firing, cancelling and listing are separate tools, and
 * `/loop` is sugar that creates a recurring job and runs it once immediately.
 *
 * The state machine takes its clock and its fire callback by injection, so a
 * 30-day expiry is checked in microseconds instead of a month.
 */

import { randomUUID } from "node:crypto";
import {
	DEFAULT_MAX_AGE_DAYS,
	describeCron,
	isExpired,
	nextCronTime,
	oneShotFireTime,
	parseCron,
	recurringFireTime,
} from "./schedule.ts";

/** One scheduled job. */
export interface Job {
	readonly id: string;
	/** The cron expression exactly as given. */
	readonly cron: string;
	/** The prompt re-run on each fire. */
	readonly prompt: string;
	/** Recurring until cancelled, or fire once and delete. */
	readonly recurring: boolean;
	/** Written to disk so it survives a restart. */
	readonly durable: boolean;
	readonly createdAt: number;
	/** The last scheduled occurrence that fired, for lateness bookkeeping. */
	lastFiredAt?: number;
	/** Set when the job has had its final run and now only awaits deletion. */
	finishedAt?: number;
}

/** The persisted file's shape: a bare array of jobs. */
export type JobFile = Job[];

/**
 * The next time a job should fire, decided from its own history.
 *
 * The anchor is the last fire (or creation for a job that never fired), never
 * the current time: that is what lets a tick notice a job that came due while
 * the process was busy, and what keeps a long-idle session from silently
 * skipping every occurrence in between.
 */
export function nextFireTime(job: Job): number | null {
	if (job.finishedAt !== undefined) return null;
	try {
		const cron = parseCron(job.cron);
		const anchor = job.lastFiredAt ?? job.createdAt;
		const scheduled = nextCronTime(cron, anchor);
		const following = nextCronTime(cron, scheduled);
		const period = following - scheduled;
		return job.recurring
			? recurringFireTime(job.id, scheduled, period, job.cron)
			: oneShotFireTime(job.id, scheduled, job.createdAt);
	} catch {
		return null; // an unparseable stored expression must not take the loop down
	}
}

/** Whether a recurring job has reached the 30-day expiry. */
export function hasExpired(job: Job, now: number): boolean {
	return job.recurring && isExpired(job.createdAt, now);
}

export interface SchedulerOptions {
	/** Called when a job fires, with the job as it was at that moment. */
	fire: (job: Job) => void;
	/** How often to look for due jobs. */
	tickMs?: number;
	/** Injected for tests; defaults to Date.now. */
	now?: () => number;
	/** Injected for tests; defaults to setTimeout/clearTimeout. */
	setTimer?: (fn: () => void, ms: number) => unknown;
	clearTimer?: (handle: unknown) => void;
}

/**
 * The job store: add, delete, list, and fire due jobs on a tick.
 *
 * One tick at a time, like pi's own run loop: a fire that starts a turn must
 * not overlap the next tick's decision. `start`/`stop` bracket the timer so a
 * `session_shutdown` leaves nothing running.
 */
export class Scheduler {
	#jobs: Job[] = [];
	#options: SchedulerOptions;
	#timer: unknown;
	#started = false;
	#firing = false;

	constructor(options: SchedulerOptions) {
		this.#options = options;
	}

	get jobs(): readonly Job[] {
		return this.#jobs;
	}

	#now(): number {
		return (this.#options.now ?? Date.now)();
	}

	#setTimer(fn: () => void, ms: number): unknown {
		const handle = (this.#options.setTimer ?? setTimeout)(fn, ms);
		// An armed job must not keep the process alive on its own: the session
		// owns the lifetime, and a pending 30-minute timer would otherwise stop
		// `--print` runs and tests from ever exiting.
		if (this.#options.setTimer === undefined) {
			(handle as ReturnType<typeof setTimeout>).unref?.();
		}
		return handle;
	}

	#clearTimer(handle: unknown): void {
		if (handle === undefined) return;
		(this.#options.clearTimer ?? clearTimeout)(handle as ReturnType<typeof setTimeout>);
	}

	/** Add a job, refusing an invalid expression or an empty prompt. */
	add(input: { cron: string; prompt: string; recurring?: boolean; durable?: boolean }): { job: Job } | { error: string } {
		try {
			parseCron(input.cron);
		} catch (cause) {
			return { error: cause instanceof Error ? cause.message : String(cause) };
		}
		if (input.prompt.trim() === "") return { error: "prompt cannot be empty" };
		const job: Job = {
			id: randomUUID(),
			cron: input.cron.trim(),
			prompt: input.prompt,
			recurring: input.recurring ?? true,
			durable: input.durable ?? false,
			createdAt: this.#now(),
		};
		this.#jobs = [...this.#jobs, job];
		this.schedule();
		return { job };
	}

	/** Remove a job by id; false when there is no such job. */
	remove(id: string): boolean {
		const before = this.#jobs.length;
		this.#jobs = this.#jobs.filter((job) => job.id !== id);
		if (this.#jobs.length === before) return false;
		this.schedule();
		return true;
	}

	/** The jobs, soonest first, with their next fire time. */
	list(): Array<Job & { nextFireAt: number | null }> {
		return this.#jobs
			.map((job) => ({ ...job, nextFireAt: nextFireTime(job) }))
			.sort((a, b) => (a.nextFireAt ?? Number.MAX_SAFE_INTEGER) - (b.nextFireAt ?? Number.MAX_SAFE_INTEGER));
	}

	/** Replace the whole store, as a restart or a durable-file load does. */
	load(jobs: readonly Job[]): void {
		this.#jobs = jobs.map((job) => ({ ...job }));
		this.schedule();
	}

	start(): void {
		this.#started = true;
		this.schedule();
	}

	stop(): void {
		this.#started = false;
		this.#clearTimer(this.#timer);
		this.#timer = undefined;
	}

	/** Arm one timer for the soonest job; re-armed after each fire and change. */
	schedule(): void {
		this.#clearTimer(this.#timer);
		this.#timer = undefined;
		if (!this.#started || this.#firing) return;
		const now = this.#now();
		let soonest = Number.POSITIVE_INFINITY;
		for (const job of this.#jobs) {
			const at = nextFireTime(job);
			if (at !== null && at < soonest) soonest = at;
		}
		if (!Number.isFinite(soonest)) return;
		const delay = Math.max(0, soonest - now);
		this.#timer = this.#setTimer(() => this.tick(), delay);
	}

	/** Fire every job that is due now, then re-arm. Exposed for tests. */
	tick(): void {
		if (this.#firing) return;
		this.#firing = true;
		const now = this.#now();
		const due = this.#jobs.filter((job) => {
			const at = nextFireTime(job);
			return at !== null && at <= now;
		});
		try {
			for (const job of due) {
				if (hasExpired(job, now)) {
					// The final run: fire once more, flagged, then delete.
					this.#jobs = this.#jobs.map((current) =>
						current.id === job.id ? { ...current, lastFiredAt: now, finishedAt: now } : current,
					);
					this.#options.fire({ ...job, lastFiredAt: now, finishedAt: now });
					this.#jobs = this.#jobs.filter((current) => current.id !== job.id || current.recurring === false);
					continue;
				}
				if (!job.recurring) {
					this.#jobs = this.#jobs.filter((current) => current.id !== job.id);
				} else {
					this.#jobs = this.#jobs.map((current) =>
						current.id === job.id ? { ...current, lastFiredAt: now } : current,
					);
				}
				this.#options.fire({ ...job, lastFiredAt: now });
			}
		} finally {
			this.#firing = false;
			this.schedule();
		}
	}
}

/** The confirmation line for a new job, with the 30-day caveat. */
export function createdMessage(job: Job): string {
	const cadence = describeCron(job.cron);
	const when = job.recurring
		? `Recurring ${cadence}. Recurring tasks auto-expire after ${String(DEFAULT_MAX_AGE_DAYS)} days; cancel sooner with /loop cancel ${job.id}.`
		: `One-shot at ${cadence}; it deletes itself after firing.`;
	const scope = job.durable ? "Saved durably, so it survives a restart." : "Session-only: gone when this session ends.";
	return `Scheduled ${job.id}: ${job.cron} (${cadence}). ${when} ${scope}`;
}

/** The advisory about a fire removed without running (interrupt, shutdown). */
export const UNSCHEDULED_NOTE =
	"A queued fire removed without being started (an interrupt or the session ending) never runs.";
