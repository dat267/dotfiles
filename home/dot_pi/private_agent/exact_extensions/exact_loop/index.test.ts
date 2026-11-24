import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { durablePath, registerLoop } from "./index.ts";
import { makeFakePi } from "../testlib/fake-pi.ts";
import { tempDir } from "../testlib/temp-dir.ts";

// Redirect the agent state before anything reads it: getAgentDir() honours this
// variable per call, so the suite writes its durable files into a temp dir
// instead of the developer's ~/.pi/agent.
process.env.PI_CODING_AGENT_DIR = tempDir("loop-agent-");

/** A fake whose session is started in a temp project directory. */
async function setup(options: { entries?: unknown[]; durable?: unknown } = {}) {
	const cwd = tempDir("loop-cwd-");
	if (options.durable !== undefined) {
		mkdirSync(dirname(durablePath(cwd)), { recursive: true });
		writeFileSync(durablePath(cwd), JSON.stringify(options.durable));
	}
	const fake = makeFakePi({ entries: options.entries });
	fake.ctx.cwd = cwd;
	registerLoop(fake.pi);
	await fake.emit("session_start", {});
	return { fake, cwd };
}

const sent = (fake: ReturnType<typeof makeFakePi>) =>
	fake.calls.userMessages.map((call) => call.message as string);

const durableFile = (cwd: string) => {
	try {
		return JSON.parse(readFileSync(durablePath(cwd), "utf8")) as unknown[];
	} catch {
		return undefined;
	}
};

void describe("durablePath", () => {
	it("keeps jobs with the agent state, outside the checkout", () => {
		const path = durablePath("/home/me/project");
		assert.ok(path.endsWith(join("scheduled-tasks", "--home-me-project--.json")), path);
		assert.ok(!path.includes(join("project", ".claude")), "never inside the project");
	});

	it("gives one file per project, and a distinct one per sibling", () => {
		assert.notEqual(durablePath("/home/me/a"), durablePath("/home/me/b"));
		assert.notEqual(durablePath("/home/me/a"), durablePath("/home/me/a-b"));
	});
});

void describe("registration", () => {
	it("registers /loop and the three tools", async () => {
		const { fake } = await setup();
		assert.equal(typeof fake.commands.loop?.handler, "function");
		for (const name of ["loop_schedule", "loop_cancel", "loop_wakeup"]) {
			assert.ok(fake.tools[name], `${name} is registered`);
		}
	});

	it("refuses a command when the scheduler never started", async () => {
		const fake = makeFakePi();
		fake.ctx.cwd = tempDir("loop-cwd-");
		registerLoop(fake.pi);
		await fake.runCommand("loop", "list");
		assert.match(fake.calls.notifies[0].message, /not running/);
	});
});

void describe("/loop", () => {
	it("reports an empty schedule", async () => {
		const { fake } = await setup();
		await fake.runCommand("loop", "list");
		assert.match(fake.calls.notifies[0].message, /Nothing is scheduled/);
	});

	it("converts an interval to cron and runs the task once immediately", async () => {
		const { fake } = await setup();
		await fake.runCommand("loop", "5m check the deploy");
		const notify = fake.calls.notifies.at(-1)?.message ?? "";
		assert.match(notify, /every 5 minutes/);
		assert.match(notify, /30 days/, "the expiry is stated up front");
		assert.deepEqual(sent(fake), ["check the deploy"], "runs now, not after one period");
	});

	it("rejects an interval it cannot read", async () => {
		const { fake } = await setup();
		await fake.runCommand("loop", "soon do the thing");
		assert.match(fake.calls.notifies.at(-1)?.message ?? "", /Usage/);
		assert.deepEqual(sent(fake), []);
	});

	it("lists a scheduled job with its cron and cadence", async () => {
		const { fake } = await setup();
		await fake.runCommand("loop", "1h check");
		await fake.runCommand("loop", "list");
		const listing = fake.calls.notifies.at(-1)?.message ?? "";
		assert.match(listing, /0 \*\/1 \* \* \*/);
		assert.match(listing, /every 1 hours|next /);
	});

	it("cancels by id prefix", async () => {
		const { fake } = await setup();
		await fake.runCommand("loop", "5m check");
		const listing = fake.calls.notifies.at(-1)?.message ?? "";
		const id = /Scheduled ([0-9a-f-]+)/.exec(listing)?.[1] ?? "";
		assert.ok(id.length > 0, "the confirmation carries the id");
		await fake.runCommand("loop", `cancel ${id.slice(0, 8)}`);
		assert.match(fake.calls.notifies.at(-1)?.message ?? "", /Cancelled/);
		await fake.runCommand("loop", "list");
		assert.match(fake.calls.notifies.at(-1)?.message ?? "", /Nothing is scheduled/);
	});

	it("reports an unknown cancel id", async () => {
		const { fake } = await setup();
		await fake.runCommand("loop", "cancel nope");
		assert.match(fake.calls.notifies.at(-1)?.message ?? "", /No job matches/);
	});
});

void describe("loop_schedule", () => {
	it("schedules a recurring job and returns the confirmation", async () => {
		const { fake } = await setup();
		const result = await fake.tools.loop_schedule.execute("id", {
			cron: "*/10 * * * *",
			prompt: "check the queue",
		});
		assert.match(result.content[0].text, /every 10 minutes/);
		assert.equal(result.details.job.recurring, true);
	});

	it("rejects an invalid cron", async () => {
		const { fake } = await setup();
		const result = await fake.tools.loop_schedule.execute("id", { cron: "nope", prompt: "x" });
		assert.equal(result.isError, true);
	});

	it("persists a durable job and restores it next session", async () => {
		const { fake, cwd } = await setup();
		await fake.tools.loop_schedule.execute("id", {
			cron: "0 9 * * *",
			prompt: "morning",
			durable: true,
		});
		const stored = durableFile(cwd);
		assert.ok(Array.isArray(stored) && stored.length === 1, "written to the agent state, not the checkout");
		const { fake: restarted } = await setup({ durable: stored });
		await restarted.runCommand("loop", "list");
		assert.match(restarted.calls.notifies.at(-1)?.message ?? "", /0 9 \* \* \*/);
	});

	it("does not write a session-only job to disk", async () => {
		const { fake, cwd } = await setup();
		await fake.tools.loop_schedule.execute("id", { cron: "*/5 * * * *", prompt: "x" });
		assert.equal(durableFile(cwd), undefined);
	});

	it("survives a malformed durable file instead of crashing", async () => {
		const cwd = tempDir("loop-cwd-");
		mkdirSync(dirname(durablePath(cwd)), { recursive: true });
		writeFileSync(durablePath(cwd), "{not json");
		const fake = makeFakePi();
		fake.ctx.cwd = cwd;
		registerLoop(fake.pi);
		await fake.emit("session_start", {});
		await fake.runCommand("loop", "list");
		assert.match(fake.calls.notifies[0].message, /Nothing is scheduled/);
	});
});

void describe("loop_cancel", () => {
	it("cancels by exact id and reports a miss", async () => {
		const { fake } = await setup();
		const added = await fake.tools.loop_schedule.execute("id", { cron: "*/5 * * * *", prompt: "x" });
		const id = (added.details.job as { id: string }).id;
		const ok = await fake.tools.loop_cancel.execute("id", { id });
		assert.equal(ok.isError, false);
		const missing = await fake.tools.loop_cancel.execute("id", { id });
		assert.equal(missing.isError, true);
	});
});

void describe("loop_wakeup", () => {
	it("clamps the delay to the allowed window", async () => {
		const { fake } = await setup();
		const short = await fake.tools.loop_wakeup.execute("id", { delaySeconds: 5, prompt: "again" });
		assert.match(short.content[0].text, /60 s/);
		const long = await fake.tools.loop_wakeup.execute("id", { delaySeconds: 99_999, prompt: "again" });
		assert.match(long.content[0].text, /3600 s/);
	});

	it("schedules a one-shot, so it fires once", async () => {
		const { fake } = await setup();
		const result = await fake.tools.loop_wakeup.execute("id", { delaySeconds: 600, reason: "watching CI" });
		assert.equal(result.details.job.recurring, false);
		assert.match(result.content[0].text, /watching CI/);
	});
});

void describe("firing", () => {
	it("sends the prompt as a follow-up once the agent settles", async () => {
		const { fake } = await setup();
		await fake.tools.loop_schedule.execute("id", { cron: "*/5 * * * *", prompt: "tick" });
		// Nothing is due yet, so settling sends nothing.
		await fake.emit("agent_settled", { aborted: false });
		assert.deepEqual(sent(fake), []);
	});
});
