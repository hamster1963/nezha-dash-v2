import { describe, expect, it } from "vitest";
import { inventory } from "@/features/docker/keys";
import {
	acceptSnapshot,
	cardStatus,
	elapsed,
	healthCheck,
	imageTag,
	issue,
	lifecycle,
} from "@/features/docker/snapshot";

describe("read-only user inventory", () => {
	const full = { status: "ready", version: "a" };
	const row = {
		name: "web",
		id: "abc",
		image: "web",
		state: "running",
		created: 100,
	};
	it("discards authorized details on public projection or replacement", () => {
		const privateRow = {
			...row,
			network_mode: "private-net",
			ports: [
				{ IP: "192.0.2.1", PublicPort: 8080, PrivatePort: 80, Type: "tcp" },
			],
		};
		const base = acceptSnapshot(undefined, {
			...full,
			containers: [privateRow],
		});
		expect(base.containers?.[0]).toMatchObject(privateRow);
		const projected = { status: "ready", summary: [1, 1, 0, 0] };
		const summary = inventory({ ...base, ...projected, unchanged: true }, true);
		expect(acceptSnapshot(base, summary)).toStrictEqual(projected);
		const next = acceptSnapshot(base, {
			...full,
			version: "b",
			containers: [row],
		});
		expect(next.containers?.[0]?.network_mode).toBeUndefined();
		expect(next.containers?.[0]?.ports).toBeUndefined();
	});
	it("does not infer a tag from a port or digest", () => {
		expect(imageTag("localhost:5000/nginx")).toBe("");
		expect(imageTag("app@sha256:abc")).toBe("");
		expect(imageTag("localhost:5000/app:v1@sha256:abc")).toBe("v1");
		expect(imageTag("app")).toBe("");
	});
	it.each([
		["exited", undefined, "exited", false],
		["dead", undefined, "dead", true],
		["running", undefined, "running", false],
		["running", "healthy", "running", false],
		["running", "starting", "starting", false],
		["running", "unhealthy", "unhealthy", true],
		["running", "unexpected", "unknown", false],
		["restarting", "healthy", "restarting", true],
		["restarting", "starting", "restarting", true],
		["exited", "unhealthy", "exited", false],
		["paused", "unhealthy", "paused", false],
		["created", "healthy", "created", false],
		["dead", "healthy", "dead", true],
		["removing", "starting", "removing", false],
		["", "healthy", "unknown", false],
		["healthy", "healthy", "unknown", false],
	] as const)("shows %s with %s as %s", (state, health, expected, problem) => {
		const r = { ...row, state, health };
		expect(cardStatus(r)).toBe(expected);
		expect(issue(r)).toBe(problem);
	});
	it("keeps lifecycle and health domains separate", () => {
		expect(lifecycle("unhealthy")).toBe("unknown");
		expect(healthCheck("running")).toBe("unknown");
		expect(healthCheck()).toBe("unknown");
	});
	it("requires a valid observed start", () => {
		expect(elapsed(row, 300)).toBeNull();
		expect(elapsed({ ...row, state: "exited", started: 110 }, 300)).toBeNull();
		expect(elapsed({ ...row, started: 99 }, 300)).toBeNull();
		expect(elapsed({ ...row, started: 305 }, 300)).toBeNull();
		expect(elapsed({ ...row, started: 110 }, 300)).toBe(190);
	});

	it("reuses rows only for an unchanged version in the same view", () => {
		const base = acceptSnapshot(undefined, { ...full, containers: [row] });
		const same = { ...full, unchanged: true };
		expect(acceptSnapshot(base, same).containers).toBe(base.containers);
		expect(() => acceptSnapshot(undefined, same)).toThrow();
		expect(() => acceptSnapshot(base, { ...same, version: "b" })).toThrow();
		expect(() =>
			acceptSnapshot(base, { ...full, containers: [row, row] }),
		).toThrow();
		expect(
			acceptSnapshot(base, { ...full, containers: [] }).containers,
		).toEqual([]);
	});
});

it("consumes descriptive fields and rejects internal or mixed responses", () => {
	const row = { i: "i", n: "app", s: "running", g: "app:1" };
	const p = [{ a: "::1", u: 8080, d: 80, y: "tcp" }];
	const page = { q: "ready", v: "vv", c: [{ ...row, p }] };
	const ports = [{ IP: "::1", PublicPort: 8080, PrivatePort: 80, Type: "tcp" }];
	const long = {
		status: "ready",
		version: "vv",
		containers: [
			{ id: "i", name: "app", state: "running", image: "app:1", ports },
		],
	};
	expect(inventory(long)).toEqual(long);
	expect(
		inventory({ status: "ready", updated_at: 0, containers: null }, true),
	).toEqual({
		status: "ready",
		updated_at: 0,
		containers: null,
	});
	expect(() => inventory(page)).toThrow();
	for (const input of [
		{ status: "ready", updated_at: 1 },
		page,
		long,
		{ q: "ready", e: { abc: ["private"] } },
		{ q: "ready", h: [{ n: "private" }] },
	])
		expect(() => inventory(input, true)).toThrow();
	expect(inventory({ status: "ready", containers: null }, true)).toEqual({
		status: "ready",
		containers: null,
	});
	for (const summary of [
		[1, 2, 0, 0],
		[2, 1, 2, 0],
		[1, 0, 0, 2],
		[513, 0, 0, 0],
	]) {
		expect(() => inventory({ status: "ready", summary })).toThrow();
		expect(() => inventory({ status: "ready", summary }, true)).toThrow();
	}
	expect(inventory({ ...long, summary: [1, 1, 0, 0] })).toEqual({
		status: "ready",
		summary: [1, 1, 0, 0],
	});
	for (const invalid of [
		{ z: [{ i: 1, n: "host", ...page }] },
		{ nodes: [long] },
		{ ...page, status: "ready" },
		{ ...long, c: page.c },
		{ ...long, containers: [{ ...long.containers[0], i: "collision" }] },
	])
		expect(() => inventory(invalid)).toThrow();
});
