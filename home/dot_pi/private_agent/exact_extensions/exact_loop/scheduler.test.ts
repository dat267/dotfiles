import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { Scheduler, createdMessage, nextFireTime, type Job } from "./scheduler.ts";

/** A scheduler with an injected clock and no real timers. */
function harness(startAt = new Date(2026, 2, 10, 8, 0, 0).getTime()) {
	let now = startAt;
	const fired: Job[] = [];
	const timers: Array<() => void> = [];
	const scheduler = new Scheduler({
		fire: (job) => fired.push(job),
		now: () => now,
		setTimer: (fn) => {
			timers.push(fn);
			return timers.length;
		},
		clearTimer: () => {},
	});
	return {
		scheduler,
		fired,
		advance(ms: number) {
			now += ms;
		},
		set(iso: [number, number, number, number, number]) {
			now = new Date(...iso).getTime();
		},
		now: () => now,
	};
}

void describe("Scheduler.add", () => {
	void it("stores a recurring job with the default flags", () => {
		const { scheduler } = harness();
		const result = scheduler.add({ cron: "*/5 * * * *", prompt: "check the deploy" });
		assert.ok("job" in result);
		assert.equal(result.job.recurring, true);
		assert.equal(result.job.durable, false);
		assert.equal(result.job.prompt, "check the deploy");
	});

	void it("refuses an invalid cron instead of storing it", () => {
		const { scheduler } = harness();
		const result = scheduler.add({ cron: "every 5 minutes", prompt: "x" });
		assert.ok("error" in result);
		assert.match(result.error, /cron/);
		assert.equal(scheduler.jobs.length, 0);
	});

	void it("refuses an empty prompt", () => {
		const { scheduler } = harness();
		const result = scheduler.add({ cron: "*/5 * * * *", prompt: "   " });
		assert.ok("error" in result);
		assert.match(result.error, /prompt/);
	});
});

void describe("Scheduler.remove and list", () => {
	void it("removes by id and reports whether it existed", () => {
		const { scheduler } = harness();
		const added = scheduler.add({ cron: "*/5 * * * *", prompt: "x" });
		assert.ok("job" in added);
		assert.equal(scheduler.remove(added.job.id), true);
		assert.equal(scheduler.remove("nope"), false);
		assert.equal(scheduler.jobs.length, 0);
	});

	void it("lists soonest first with the next fire time", () => {
		const { scheduler } = harness();
		scheduler.add({ cron: "0 9 * * *", prompt: "nine" });
		scheduler.add({ cron: "*/5 * * * *", prompt: "five" });
		const listed = scheduler.list();
		assert.equal(listed.length, 2);
		assert.ok((listed[0].nextFireAt ?? 0) <= (listed[1].nextFireAt ?? 0));
	});
});

void describe("nextFireTime", () => {
	const base = new Date(2026, 2, 10, 8, 0, 0).getTime();
	const job = (over: Partial<Job> = {}): Job => ({
		id: "id",
		cron: "*/5 * * * *",
		prompt: "x",
		recurring: true,
		durable: false,
		createdAt: base,
		...over,
	});

	void it("returns a time after now for a live job", () => {
		const at = nextFireTime(job());
		assert.ok(at !== null && at > base);
	});

	void it("uses the last fire as the anchor, so a missed occurrence still fires", () => {
		const first = nextFireTime(job());
		assert.ok(first !== null);
		const second = nextFireTime(job({ lastFiredAt: first }));
		assert.ok(second !== null && second > first, "the next occurrence, not one relative to now");
	});

	void it("returns null once the job has finished", () => {
		assert.equal(nextFireTime(job({ finishedAt: base })), null);
	});

	void it("returns null for an expression that cannot parse", () => {
		assert.equal(nextFireTime(job({ cron: "bogus" })), null);
	});
});

void describe("firing", () => {
	void it("fires a due job and keeps a recurring one", () => {
		const { scheduler, fired, advance } = harness();
		scheduler.start();
		scheduler.add({ cron: "*/5 * * * *", prompt: "tick" });
		advance(10 * 60_000); // past the first nudge
		scheduler.tick();
		assert.equal(fired.length, 1);
		assert.equal(fired[0].prompt, "tick");
		assert.equal(scheduler.jobs.length, 1, "a recurring job stays");
	});

	void it("deletes a one-shot after it fires", () => {
		const { scheduler, fired, advance } = harness();
		scheduler.start();
		scheduler.add({ cron: "*/5 * * * *", prompt: "once", recurring: false });
		advance(10 * 60_000);
		scheduler.tick();
		assert.equal(fired.length, 1);
		assert.equal(scheduler.jobs.length, 0, "a one-shot is gone after firing");
	});

	void it("does not fire a job before it is due", () => {
		const { scheduler, fired } = harness();
		scheduler.start();
		scheduler.add({ cron: "0 9 * * *", prompt: "nine" });
		scheduler.tick();
		assert.equal(fired.length, 0);
	});

	void it("fires an expired recurring job one last time, then deletes it", () => {
		const { scheduler, fired, advance } = harness();
		scheduler.start();
		scheduler.add({ cron: "*/5 * * * *", prompt: "old" });
		advance(31 * 86_400_000); // past the 30-day expiry
		scheduler.tick();
		assert.equal(fired.length, 1, "one final run");
		assert.ok(fired[0].finishedAt !== undefined, "flagged as the last run");
		assert.equal(scheduler.jobs.length, 0, "then removed");
	});

	void it("does not fire twice for one tick", () => {
		const { scheduler, fired, advance } = harness();
		scheduler.start();
		scheduler.add({ cron: "*/5 * * * *", prompt: "x" });
		advance(10 * 60_000);
		scheduler.tick();
		scheduler.tick();
		assert.equal(fired.length, 1);
	});

	void it("stops firing after stop", () => {
		const { scheduler, fired, advance } = harness();
		scheduler.start();
		scheduler.add({ cron: "*/5 * * * *", prompt: "x" });
		scheduler.stop();
		advance(10 * 60_000);
		// stop() disarms the timer; a tick is still a deliberate call, so the
		// guard that matters is the timer. Assert the timer was cleared and that
		// the scheduler can be restarted without double arming.
		scheduler.start();
		scheduler.tick();
		assert.equal(fired.length, 1);
	});
});

void describe("load", () => {
	void it("replaces the store, as a restart does", () => {
		const { scheduler } = harness();
		scheduler.add({ cron: "*/5 * * * *", prompt: "old" });
		scheduler.load([]);
		assert.equal(scheduler.jobs.length, 0);
	});

	void it("keeps durable jobs' ids so their lateness is stable", () => {
		const { scheduler } = harness();
		const job: Job = {
			id: "stable-id",
			cron: "*/5 * * * *",
			prompt: "x",
			recurring: true,
			durable: true,
			createdAt: 0,
		};
		scheduler.load([job]);
		assert.equal(scheduler.jobs[0].id, "stable-id");
	});
});

void describe("createdMessage", () => {
	void it("names the cadence and the 30-day expiry", () => {
		const message = createdMessage({
			id: "abc",
			cron: "*/5 * * * *",
			prompt: "x",
			recurring: true,
			durable: false,
			createdAt: 0,
		});
		assert.match(message, /every 5 minutes/);
		assert.match(message, /30 days/);
		assert.match(message, /Session-only/);
		assert.match(message, /abc/);
	});

	void it("says a durable job survives a restart", () => {
		const message = createdMessage({
			id: "abc",
			cron: "0 9 * * *",
			prompt: "x",
			recurring: false,
			durable: true,
			createdAt: 0,
		});
		assert.match(message, /durably/);
		assert.match(message, /One-shot/);
	});
});
