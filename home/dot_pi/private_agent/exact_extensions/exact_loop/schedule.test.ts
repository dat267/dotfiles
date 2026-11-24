import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import {
	SCHEDULE_LIMITS,
	DEFAULT_MAX_AGE_DAYS,
	clampWakeupSeconds,
	describeCron,
	intervalToCron,
	isExpired,
	jobFraction,
	nextCronTime,
	oneShotFireTime,
	parseCron,
	recurringFireTime,
} from "./schedule.ts";

void describe("the schedule constants", () => {
	void it("keeps the scheduler numbers", () => {
		assert.deepEqual(SCHEDULE_LIMITS, {
			recurringFrac: 0.5,
			recurringCapMs: 1_800_000,
			oneShotMaxMs: 90_000,
			oneShotFloorMs: 0,
			oneShotMinuteMod: 30,
			recurringMaxAgeMs: 2_592_000_000,
			cacheLeadMs: 15_000,
		});
	});

	void it("derives the 30-day expiry the tool prompt tells users about", () => {
		assert.equal(DEFAULT_MAX_AGE_DAYS, 30);
	});
});

void describe("parseCron", () => {
	void it("reads a plain 5-field expression", () => {
		assert.deepEqual(parseCron("0 9 * * 1-5"), {
			minute: [0],
			hour: [9],
			dayOfMonth: [...Array(31)].map((_, i) => i + 1),
			month: [...Array(12)].map((_, i) => i + 1),
			dayOfWeek: [1, 2, 3, 4, 5],
		});
	});

	void it("expands steps, ranges and lists", () => {
		assert.deepEqual(parseCron("*/5 0-2 1,15 * *").minute, [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
		assert.deepEqual(parseCron("*/5 0-2 1,15 * *").hour, [0, 1, 2]);
		assert.deepEqual(parseCron("*/5 0-2 1,15 * *").dayOfMonth, [1, 15]);
	});

	void it("treats 7 as Sunday, like cron", () => {
		assert.deepEqual(parseCron("0 0 * * 7").dayOfWeek, [0]);
	});

	void it("rejects the wrong field count", () => {
		assert.throws(() => parseCron("0 9 *"), /needs 5 fields/);
	});

	void it("rejects out-of-range values instead of clamping", () => {
		assert.throws(() => parseCron("60 * * * *"), /out of range/);
		assert.throws(() => parseCron("0 24 * * *"), /out of range/);
		assert.throws(() => parseCron("0 0 * * 8"), /out of range/);
	});

	void it("rejects a bad step", () => {
		assert.throws(() => parseCron("*/0 * * * *"), /bad step/);
	});
});

void describe("nextCronTime", () => {
	// Built from local parts on purpose: cron runs in the user's local time, so a
	// UTC literal would only pass in UTC.
	const local = (month: number, day: number, hour: number, minute: number) =>
		new Date(2026, month - 1, day, hour, minute, 30).getTime();
	const parts = (ms: number) => {
		const d = new Date(ms);
		return { month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), seconds: d.getSeconds() };
	};

	void it("finds the next matching minute, strictly after now", () => {
		const next = parts(nextCronTime(parseCron("0 9 * * *"), local(3, 10, 8, 59)));
		assert.deepEqual(next, { month: 3, day: 10, hour: 9, minute: 0, seconds: 0 });
	});

	void it("rolls to tomorrow when today's time already passed", () => {
		const next = parts(nextCronTime(parseCron("0 9 * * *"), local(3, 10, 9, 0)));
		assert.deepEqual(next, { month: 3, day: 11, hour: 9, minute: 0, seconds: 0 });
	});

	void it("handles a weekday-only schedule", () => {
		// 2026-03-13 is a Friday; the next weekday 09:00 is Monday the 16th.
		const next = parts(nextCronTime(parseCron("0 9 * * 1-5"), local(3, 13, 10, 0)));
		assert.deepEqual(next, { month: 3, day: 16, hour: 9, minute: 0, seconds: 0 });
	});
});

void describe("jobFraction", () => {
	void it("is stable for one id and differs between ids", () => {
		assert.equal(jobFraction("job-a"), jobFraction("job-a"));
		assert.notEqual(jobFraction("job-a"), jobFraction("job-b"));
	});

	void it("stays within 0..1", () => {
		for (const id of ["a", "bb", "ccc", "job-1234"]) {
			const value = jobFraction(id);
			assert.ok(value >= 0 && value <= 1, `${id} gave ${String(value)}`);
		}
	});
});

void describe("recurringFireTime", () => {
	void it("runs late by a per-job fraction of the period", () => {
		const scheduled = 1_000_000_000_000;
		const period = 3_600_000; // hourly
		const fire = recurringFireTime("job-x", scheduled, period, "0 * * * *");
		const lateness = fire - scheduled;
		const expected = Math.min(jobFraction("job-x") * SCHEDULE_LIMITS.recurringFrac * period, SCHEDULE_LIMITS.recurringCapMs);
		assert.ok(lateness >= 0, "never fires before the occurrence");
		assert.ok(Math.abs(lateness - expected) < 1, `${String(lateness)} != ${String(expected)}`);
	});

	void it("caps the lateness at 30 minutes for a long period", () => {
		const scheduled = 1_000_000_000_000;
		const period = 24 * 3_600_000; // daily
		const fire = recurringFireTime("a-job-with-a-late-fraction", scheduled, period, "0 9 * * *");
		assert.ok(fire - scheduled <= SCHEDULE_LIMITS.recurringCapMs);
	});

	void it("pulls a step schedule to the cache lead when the period is long", () => {
		// For a *\/N * * * * schedule when cacheLeadMs < period and
		// period - lead < 300000, fire at period - lead instead of the fraction.
		const scheduled = 1_000_000_000_000;
		const period = 300_000; // a 5-minute step: 300000 - 15000 = 285000 < 300000
		const fire = recurringFireTime("id", scheduled, period, "*/5 * * * *");
		assert.equal(fire - scheduled, period - SCHEDULE_LIMITS.cacheLeadMs);
		// a 6-minute step is past the window, so the fraction applies again
		const six = recurringFireTime("id", scheduled, 360_000, "*/6 * * * *");
		const expected = Math.min(jobFraction("id") * SCHEDULE_LIMITS.recurringFrac * 360_000, SCHEDULE_LIMITS.recurringCapMs);
		assert.ok(Math.abs(six - scheduled - expected) < 1);
	});

	void it("leaves a step schedule late when its period is already short", () => {
		const scheduled = 1_000_000_000_000;
		const period = 120_000; // 2 minutes, well under the 5-minute cache window
		const fire = recurringFireTime("id", scheduled, period, "*/2 * * * *");
		const expected = Math.min(jobFraction("id") * SCHEDULE_LIMITS.recurringFrac * period, SCHEDULE_LIMITS.recurringCapMs);
		assert.ok(Math.abs(fire - scheduled - expected) < 1);
	});
});

void describe("oneShotFireTime", () => {
	const minute = 60_000;
	// Local parts: which minute a timestamp lands on is a local-time question.
	const local = (day: number, hour: number, minuteOfHour: number) =>
		new Date(2026, 2, day, hour, minuteOfHour, 0).getTime();

	void it("leaves a non-round minute alone", () => {
		const scheduled = local(10, 14, 7);
		assert.equal(oneShotFireTime("id", scheduled, 0), scheduled);
	});

	void it("runs early, never late, on :00 and :30", () => {
		for (const minuteOfHour of [0, 30]) {
			const scheduled = local(10, 14, minuteOfHour);
			const fire = oneShotFireTime("job-q", scheduled, 0);
			assert.ok(fire <= scheduled, "never later than the moment named");
			assert.ok(scheduled - fire <= SCHEDULE_LIMITS.oneShotMaxMs);
		}
	});

	void it("never fires before the moment it was created", () => {
		const scheduled = local(10, 14, 0);
		const early = jobFraction("id") * SCHEDULE_LIMITS.oneShotMaxMs;
		// A job created inside the early-nudge window is held at its creation time.
		const notBefore = scheduled - early / 2;
		assert.equal(oneShotFireTime("id", scheduled, notBefore), notBefore);
		// Created well before the slot, the nudge applies in full.
		const longBefore = scheduled - 10 * minute;
		assert.equal(oneShotFireTime("id", scheduled, longBefore), scheduled - early);
	});
});

void describe("isExpired", () => {
	void it("expires a recurring job at 30 days", () => {
		const created = 1_700_000_000_000;
		assert.equal(isExpired(created, created + 29 * 86_400_000), false);
		assert.equal(isExpired(created, created + 30 * 86_400_000), true);
	});
});

void describe("clampWakeupSeconds", () => {
	void it("clamps to the [60, 3600] window", () => {
		assert.equal(clampWakeupSeconds(5), 60);
		assert.equal(clampWakeupSeconds(600), 600);
		assert.equal(clampWakeupSeconds(99_999), 3600);
	});

	void it("falls back to the floor for a non-finite delay", () => {
		assert.equal(clampWakeupSeconds(Number.NaN), 60);
	});
});

void describe("intervalToCron", () => {
	void it("maps the documented interval examples", () => {
		assert.equal(intervalToCron("5m"), "*/5 * * * *");
		assert.equal(intervalToCron("1h"), "0 */1 * * *");
		assert.equal(intervalToCron("1d"), "0 0 */1 * *");
	});

	void it("rounds seconds up to the nearest minute", () => {
		assert.equal(intervalToCron("90s"), "*/2 * * * *");
		assert.equal(intervalToCron("30s"), "* * * * *");
	});

	void it("rejects what is not an interval", () => {
		assert.equal(intervalToCron("soon"), null);
		assert.equal(intervalToCron("0m"), null);
		assert.equal(intervalToCron("5"), null);
	});
});

void describe("describeCron", () => {
	void it("names the common cadences", () => {
		assert.equal(describeCron("*/5 * * * *"), "every 5 minutes");
		assert.equal(describeCron("0 */2 * * *"), "every 2 hours");
		assert.equal(describeCron("0 * * * *"), "every hour");
		assert.equal(describeCron("30 9 * * *"), "daily at 09:30");
	});

	void it("falls back to the expression it cannot describe", () => {
		assert.equal(describeCron("15 3 1 6 *"), "15 3 1 6 *");
	});
});
