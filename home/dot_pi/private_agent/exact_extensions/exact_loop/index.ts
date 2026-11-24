/**
 * loop — scheduled tasks inside pi: cron jobs, and a self-paced wakeup.
 *
 *   /loop <interval> <prompt>   repeat a prompt or command, run once now
 *   /loop list                  what is scheduled, and when it next runs
 *   /loop cancel <id>           cancel a job
 *   loop_schedule               schedule a prompt on a 5-field local-time cron
 *                               expression, recurring or one-shot, session-only
 *                               or durable
 *   loop_cancel                 cancel by id
 *   loop_wakeup                 schedule the next turn in a self-paced loop,
 *                               clamped to [60, 3600] seconds
 *
 * A job fires only while the session is idle, a recurring job runs
 * deliberately late by a stable per-job offset, a one-shot on :00 or :30 runs
 * up to 90 s early, recurring jobs expire after 30 days with one final flagged
 * run, and a fire that is cancelled never runs. schedule.ts holds the rules.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Type, type Static } from "typebox";
import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	SCHEDULE_LIMITS,
	DEFAULT_MAX_AGE_DAYS,
	clampWakeupSeconds,
	describeCron,
	intervalToCron,
} from "./schedule.ts";
import { type Job, Scheduler, UNSCHEDULED_NOTE, createdMessage } from "./scheduler.ts";

/**
 * Where durable jobs live: with pi's own per-project state, never in the
 * checkout. The directory names mirror pi's session directories
 * (`sessions/--home-me-project--/`), so a project's jobs and its sessions sit
 * side by side and a repository stays free of runtime state.
 */
export function durablePath(cwd: string): string {
	const slug = `--${cwd.replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--`;
	return join(getAgentDir(), "scheduled-tasks", `${slug}.json`);
}

type AddArgs = Static<typeof addSchema>;
type RemoveArgs = Static<typeof removeSchema>;
type WakeupArgs = Static<typeof wakeupSchema>;

const addSchema = Type.Object({
	cron: Type.String({ description: "5-field cron in local time, e.g. \"*/5 * * * *\" or \"0 9 * * 1-5\"." }),
	prompt: Type.String({ description: "The prompt to enqueue when the job fires." }),
	recurring: Type.Optional(Type.Boolean({ default: true, description: "Recurring until cancelled, or fire once and delete." })),
	durable: Type.Optional(Type.Boolean({ default: false, description: "Persist with the agent state, under ~/.pi/agent/scheduled-tasks/, so it survives a restart." })),
});

const removeSchema = Type.Object({
	id: Type.String({ description: "The job id from /loop list." }),
});

const wakeupSchema = Type.Object({
	delaySeconds: Type.Number({ description: "Seconds to wait before the next turn; clamped to [60, 3600]." }),
	prompt: Type.Optional(Type.String({ description: "The prompt to re-run; omit for a bare reminder." })),
	reason: Type.Optional(Type.String({ description: "One line for the user about what the loop is waiting for." })),
});

/** The durable file's jobs, tolerant of a missing or malformed file. */
async function readDurable(cwd: string): Promise<Job[]> {
	try {
		const parsed: unknown = JSON.parse(await readFile(durablePath(cwd), "utf8"));
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((job): job is Job =>
			job !== null && typeof job === "object" && typeof (job as Job).id === "string" && typeof (job as Job).cron === "string",
		);
	} catch {
		return [];
	}
}

/**
 * Write the durable jobs, or delete the file when none are left.
 *
 * A session that only ever used session-only jobs leaves no file behind: an
 * empty `scheduled_tasks.json` would look like state the user has to manage.
 */
async function writeDurable(cwd: string, jobs: readonly Job[]): Promise<void> {
	const path = durablePath(cwd);
	if (jobs.length === 0) {
		await rm(path, { force: true });
		return;
	}
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, `${JSON.stringify(jobs, null, 2)}\n`, "utf8");
}

export function registerLoop(pi: ExtensionAPI): void {
	let scheduler: Scheduler | undefined;
	/** The project directory, captured once: a session does not move. */
	let projectDir = process.cwd();
	/** Fires waiting for the session to be idle before they are sent. */
	const fireQueue: Job[] = [];

	const persist = async () => {
		if (!scheduler) return;
		const durable = scheduler.jobs.filter((job) => job.durable);
		await writeDurable(projectDir, durable).catch(() => undefined);
	};

	pi.on("session_start", async (_event, ctx) => {
		projectDir = ctx.cwd;
		const durable = await readDurable(projectDir);
		scheduler = new Scheduler({
			fire: (job) => {
				fireQueue.push(job);
			},
		});
		scheduler.load(durable);
		scheduler.start();
	});

	pi.on("session_shutdown", () => {
		scheduler?.stop();
		scheduler = undefined;
	});

	// Jobs fire only while the session is idle, never mid-query. Pi's settled
	// event is that boundary: the session will not continue on its own, so a
	// queued fire can start a turn now.
	pi.on("agent_settled", async (_event) => {
		if (!scheduler || fireQueue.length === 0) return;
		const job = fireQueue.shift();
		if (!job) return;
		await persist();
		const last = job.finishedAt !== undefined ? "\n\nThis was the job's final run: it expires at 30 days and has been deleted." : "";
		pi.sendUserMessage(`${job.prompt}${last}`, { deliverAs: "followUp" });
	});

	pi.registerCommand("loop", {
		description: "Repeat a prompt on an interval, or schedule cron jobs",
		handler: async (args, ctx) => {
			const text = args.trim();
			if (!scheduler) {
				ctx.ui.notify("The scheduler is not running in this session.", "error");
				return;
			}

			if (text === "" || text === "list") {
				const jobs = scheduler.list();
				if (jobs.length === 0) {
					ctx.ui.notify("Nothing is scheduled.", "info");
					return;
				}
				const lines = jobs.map((job) => {
					const next = job.nextFireAt === null ? "never again" : new Date(job.nextFireAt).toLocaleString();
					const kind = job.recurring ? "recurring" : "one-shot";
					return `${job.id.slice(0, 8)}  ${job.cron}  ${describeCron(job.cron)}  ${kind}  next ${next}\n    ${job.prompt.slice(0, 80)}`;
				});
				ctx.ui.notify(lines.join("\n"), "info");
				return;
			}

			const cancel = /^cancel\s+(\S+)$/.exec(text);
			if (cancel) {
				const match = scheduler.jobs.find((job) => job.id === cancel[1] || job.id.startsWith(cancel[1]));
				if (!match) {
					ctx.ui.notify(`No job matches ${cancel[1]}.`, "error");
					return;
				}
				scheduler.remove(match.id);
				await persist();
				ctx.ui.notify(`Cancelled ${match.id}.`, "info");
				return;
			}

			// `/loop 5m /command` and `/loop 5m prompt text`.
			const interval = /^(\S+)\s+([\s\S]+)$/.exec(text);
			const cron = interval ? intervalToCron(interval[1]) : null;
			if (!interval || !cron) {
				ctx.ui.notify(
					"Usage: /loop <interval> <prompt>, /loop list, or /loop cancel <id>. " +
						"Intervals: 90s, 5m, 1h, 1d. Omit the interval for a self-paced loop.",
					"error",
				);
				return;
			}
			const prompt = interval[2].trim();
			const added = scheduler.add({ cron, prompt, recurring: true });
			if ("error" in added) {
				ctx.ui.notify(added.error, "error");
				return;
			}
			await persist();
			ctx.ui.notify(createdMessage(added.job), "info");
			// Run the task once immediately rather than waiting for the first
			// fire, so a loop never looks dead for one period.
			pi.sendUserMessage(prompt, { deliverAs: "followUp" });
		},
	});

	pi.registerTool({
		name: "loop_schedule",
		label: "Schedule",
		description:
			`Schedule a prompt to be enqueued at a future time: recurring on a cron schedule, or once. ` +
			`Standard 5-field cron in local time. Recurring jobs run deliberately late by a stable per-job offset ` +
			`(up to ${String(SCHEDULE_LIMITS.recurringFrac * 100)}% of the period, max 30 min); a one-shot landing on :00 or :30 runs up to 90 s early. ` +
			`Jobs fire only while the session is idle. Recurring jobs auto-expire after ${String(DEFAULT_MAX_AGE_DAYS)} days, with one final run flagged as the last. ` +
			`Prefer an off-minute (:57, :03) over :00 and :30 so schedules from many users do not land at once.`,
		parameters: addSchema,
		async execute(_id, params, _signal, _onUpdate) {
			const args = params as AddArgs;
			if (!scheduler) return { content: [{ type: "text", text: "The scheduler is not running." }], isError: true, details: {} };
			const added = scheduler.add(args);
			if ("error" in added) return { content: [{ type: "text", text: added.error }], isError: true, details: {} };
			await persist();
			return { content: [{ type: "text", text: createdMessage(added.job) }], details: { job: added.job } };
		},
	});

	pi.registerTool({
		name: "loop_cancel",
		label: "Cancel schedule",
		description: "Cancel a scheduled job by id.",
		parameters: removeSchema,
		async execute(_id, params, _signal, _onUpdate) {
			const args = params as RemoveArgs;
			if (!scheduler) return { content: [{ type: "text", text: "The scheduler is not running." }], isError: true, details: {} };
			const removed = scheduler.remove(args.id);
			await persist();
			return {
				content: [{ type: "text", text: removed ? `Cancelled ${args.id}.` : `No job with id ${args.id}.` }],
				isError: !removed,
				details: { removed },
			};
		},
	});

	pi.registerTool({
		name: "loop_wakeup",
		label: "Schedule wakeup",
		description:
			"Schedule when to resume work in a self-paced loop: the delay is clamped to [60, 3600] seconds. " +
			"Do not poll for harness work that will notify you anyway; schedule a long fallback (1200 s+) instead. " +
			"Under a 5-minute prompt-cache TTL prefer 270 s over 300 s: 300 s pays the cache miss without amortizing it.",
		parameters: wakeupSchema,
		async execute(_id, params, _signal, _onUpdate) {
			const args = params as WakeupArgs;
			if (!scheduler) return { content: [{ type: "text", text: "The scheduler is not running." }], isError: true, details: {} };
			const seconds = clampWakeupSeconds(args.delaySeconds);
			const minutes = Math.max(1, Math.round(seconds / 60));
			const added = scheduler.add({
				cron: `*/${String(minutes)} * * * *`,
				prompt: args.prompt ?? `Wake up: ${args.reason ?? "continue the loop"}`,
				recurring: false,
			});
			if ("error" in added) return { content: [{ type: "text", text: added.error }], isError: true, details: {} };
			await persist();
			return {
				content: [{
					type: "text",
					text: `Wakeup scheduled in ${String(seconds)} s (${String(minutes)} min)${args.reason ? `: ${args.reason}` : ""}.`,
				}],
				details: { seconds, job: added.job },
			};
		},
	});

	pi.on("session_start", async (_event, ctx) => {
		// Report restored jobs at launch rather than leaving the user to
		// discover them.
		if (!scheduler || scheduler.jobs.length === 0) return;
		ctx.ui.notify(`${String(scheduler.jobs.length)} scheduled job(s) restored from ${durablePath(projectDir)}. ${UNSCHEDULED_NOTE}`, "info");
	});
}

export default function (pi: ExtensionAPI) {
	registerLoop(pi);
}
