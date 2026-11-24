/**
 * schedule.ts — cron parsing and fire-time selection.
 *
 * The rules, all fixed constants so a schedule behaves the same everywhere:
 *
 *   1. A recurring job is deliberately run LATE: by a stable per-job fraction
 *      of its period, capped at 30 minutes, so many jobs set for the same
 *      wall-clock minute do not all fire at the same instant.
 *   2. A one-shot landing on :00 or :30 runs EARLY instead, up to 90 seconds,
 *      so a reminder arrives just before the moment the user named. A short
 *      `*​/N * * * *` period is pulled to the cache lead rather than the
 *      fraction, because that keeps the provider prompt cache warm.
 *   3. Recurring jobs expire: 30 days, with one final run flagged as the last.
 *   4. Self-paced wakeups clamp their delay to [60, 3600] seconds.
 *
 * Pure functions only. index.ts owns the timers and the session.
 */

/** Every tunable the scheduler exposes. */
export const SCHEDULE_LIMITS = {
	/** A recurring job runs up to this fraction of its period late. */
	recurringFrac: 0.5,
	/** ...but never more than this. */
	recurringCapMs: 1_800_000,
	/** A one-shot on :00 or :30 runs up to this much early. */
	oneShotMaxMs: 90_000,
	oneShotFloorMs: 0,
	/** Minute marks a one-shot is nudged off. */
	oneShotMinuteMod: 30,
	/** Recurring jobs auto-expire after this long (30 days). */
	recurringMaxAgeMs: 2_592_000_000,
	/** Lead kept before the next occurrence of a short step schedule. */
	cacheLeadMs: 15_000,
} as const;

/** Recurring tasks auto-expire after this many days; the user is told. */
export const DEFAULT_MAX_AGE_DAYS = SCHEDULE_LIMITS.recurringMaxAgeMs / 86_400_000;

/** A period short enough that the provider prompt cache is still warm. */
export const SHORT_PERIOD_MS = 300_000;

/** The self-paced wakeup clamp, in seconds. */
export const WAKEUP_MIN_SECONDS = 60;
export const WAKEUP_MAX_SECONDS = 3_600;

/** The one schedule shape treated specially: a fixed-minute step. */
export const STEP_CRON = /^\*\/\d+ \* \* \* \*$/;

/** A parsed 5-field cron expression, in the user's local time. */
export interface Cron {
	minute: number[];
	hour: number[];
	dayOfMonth: number[];
	month: number[];
	dayOfWeek: number[];
}

const FIELDS: ReadonlyArray<{ name: string; min: number; max: number }> = [
	{ name: "minute", min: 0, max: 59 },
	{ name: "hour", min: 0, max: 23 },
	{ name: "day-of-month", min: 1, max: 31 },
	{ name: "month", min: 1, max: 12 },
	{ name: "day-of-week", min: 0, max: 6 },
];

/** Parse one `*`, `a`, `a-b`, `a-b/s` or `*​/s` field into its allowed values. */
function parseField(text: string, min: number, max: number, name: string): number[] {
	const values = new Set<number>();
	for (const part of text.split(",")) {
		const [range, stepText] = part.split("/");
		const step = stepText === undefined ? 1 : Number(stepText);
		if (!Number.isInteger(step) || step < 1) {
			throw new Error(`cron ${name} has a bad step: ${part}`);
		}
		let from = min;
		let to = max;
		if (range !== "*") {
			const [lowText, highText] = range.split("-");
			from = Number(lowText);
			to = highText === undefined ? from : Number(highText);
			if (!Number.isInteger(from) || !Number.isInteger(to) || from < min || to > max || from > to) {
				throw new Error(`cron ${name} is out of range (${min}-${max}): ${part}`);
			}
		}
		for (let value = from; value <= to; value += step) values.add(value);
	}
	return [...values].sort((a, b) => a - b);
}

/** Parse a 5-field cron expression in local time; `0` and `7` are both Sunday. */
export function parseCron(expression: string): Cron {
	const parts = expression.trim().split(/\s+/);
	if (parts.length !== 5) {
		throw new Error(`cron needs 5 fields, got ${String(parts.length)}: ${expression}`);
	}
	const fields = parts.map((part, index) => {
		const field = FIELDS[index];
		const isDayOfWeek = field.name === "day-of-week";
		const values = parseField(part, field.min, isDayOfWeek ? 7 : field.max, field.name);
		return isDayOfWeek
			? [...new Set(values.map((value) => (value === 7 ? 0 : value)))].sort((a, b) => a - b)
			: values;
	});
	const [minute, hour, dayOfMonth, month, dayOfWeek] = fields;
	return { minute, hour, dayOfMonth, month, dayOfWeek };
}

/** The first time at or after `from` that matches, to the minute. */
export function nextCronTime(cron: Cron, from: number): number {
	const start = new Date(from);
	start.setSeconds(0, 0);
	start.setMinutes(start.getMinutes() + 1);
	const limit = from + 366 * 24 * 60 * 60 * 1000;
	for (let at = start.getTime(); at <= limit; at += 60_000) {
		const date = new Date(at);
		if (
			cron.minute.includes(date.getMinutes()) &&
			cron.hour.includes(date.getHours()) &&
			cron.dayOfMonth.includes(date.getDate()) &&
			cron.month.includes(date.getMonth() + 1) &&
			cron.dayOfWeek.includes(date.getDay())
		) {
			return at;
		}
	}
	throw new Error("cron expression never matches");
}

/** The stable per-job fraction in 0..1, derived from the job id. */
export function jobFraction(id: string): number {
	let hash = 0;
	for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 0xffffffff;
	return hash / 0xffffffff;
}

/**
 * When a recurring job actually fires.
 *
 * `scheduled` is the cron occurrence and `periodMs` the gap to the next one.
 * `id` gives the stable per-job fraction, so one job is consistently late by
 * the same amount instead of drifting. A `*​/N * * * *` schedule whose period
 * sits just past the cache window fires at `period - cacheLead` instead, which
 * keeps the wake-up inside a warm prompt cache.
 */
export function recurringFireTime(
	id: string,
	scheduled: number,
	periodMs: number,
	expression: string,
	limits = SCHEDULE_LIMITS,
): number {
	const lateness = Math.min(jobFraction(id) * limits.recurringFrac * periodMs, limits.recurringCapMs);
	if (
		STEP_CRON.test(expression) &&
		limits.cacheLeadMs > 0 &&
		limits.cacheLeadMs < periodMs &&
		periodMs >= SHORT_PERIOD_MS &&
		periodMs - limits.cacheLeadMs < SHORT_PERIOD_MS
	) {
		return scheduled + periodMs - limits.cacheLeadMs;
	}
	return scheduled + lateness;
}

/**
 * When a one-shot actually fires: early instead of late when it lands on :00
 * or :30, so the reminder arrives before the moment the user named.
 */
export function oneShotFireTime(
	id: string,
	scheduled: number,
	notBefore: number,
	limits = SCHEDULE_LIMITS,
): number {
	if (new Date(scheduled).getMinutes() % limits.oneShotMinuteMod !== 0) return scheduled;
	const early = limits.oneShotFloorMs + jobFraction(id) * (limits.oneShotMaxMs - limits.oneShotFloorMs);
	return Math.max(scheduled - early, notBefore);
}

/** Whether a job created at `createdAt` has reached the 30-day expiry. */
export function isExpired(createdAt: number, now: number, limits = SCHEDULE_LIMITS): boolean {
	return now >= createdAt + limits.recurringMaxAgeMs;
}

/** The self-paced wakeup clamp: [60, 3600] seconds; non-finite means the floor. */
export function clampWakeupSeconds(seconds: number): number {
	if (!Number.isFinite(seconds)) return WAKEUP_MIN_SECONDS;
	return Math.min(WAKEUP_MAX_SECONDS, Math.max(WAKEUP_MIN_SECONDS, Math.round(seconds)));
}

/** A cron expression from an interval like `5m`, `1h`, `2d`, `90s`; null when unparseable. */
export function intervalToCron(interval: string): string | null {
	const match = /^(\d+)([smhd])$/.exec(interval.trim());
	if (!match) return null;
	const value = Number(match[1]);
	if (!Number.isInteger(value) || value < 1) return null;
	const unit = match[2];
	if (unit === "s") {
		const minutes = Math.ceil(value / 60);
		return minutes <= 1 ? "* * * * *" : `*/${String(minutes)} * * * *`;
	}
	if (unit === "m") return value < 60 ? `*/${String(value)} * * * *` : `0 */${String(value / 60)} * * *`;
	if (unit === "h") return `0 */${String(value)} * * *`;
	return `0 0 */${String(value)} * *`;
}

/** A human cadence for a cron expression, for confirming with the user. */
export function describeCron(expression: string): string {
	const step = /^\*\/(\d+) \* \* \* \*$/.exec(expression);
	if (step) return `every ${step[1]} minutes`;
	const hourly = /^0 \*\/(\d+) \* \* \*$/.exec(expression);
	if (hourly) return `every ${hourly[1]} hours`;
	if (expression === "0 * * * *") return "every hour";
	if (expression === "* * * * *") return "every minute";
	const daily = /^(\d+) \* \* \* \*$/.exec(expression);
	if (daily) return `hourly at :${daily[1].padStart(2, "0")}`;
	const atTime = /^(\d+) (\d+) \* \* \*$/.exec(expression);
	if (atTime) return `daily at ${atTime[2].padStart(2, "0")}:${atTime[1].padStart(2, "0")}`;
	return expression;
}
