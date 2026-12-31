import { useEffect, useState } from "react";
import { ApiError } from "@/lib/http";
import { read, type Scope } from "./access";
import { counts } from "./keys";

export type Row = {
	id: string;
	name: string;
	image: string;
	health?: string;
	network_mode?: string;
	ports?:
		| "limit"
		| Array<{
				IP?: string;
				PublicPort?: number;
				PrivatePort: number;
				Type: string;
		  }>;
	state: string;
	created?: number;
	started?: number;
};
type View = {
	summary?: number[];
	server_time?: number;
	status: string;
	version?: string;
	unchanged?: boolean;
	updated_at?: number;
	containers?: Row[] | null;
};
export function lifecycle(state: string) {
	switch (state) {
		case "running":
		case "restarting":
		case "exited":
		case "paused":
		case "created":
		case "dead":
		case "removing":
			return state;
		default:
			return "unknown";
	}
}

export function healthCheck(health?: string) {
	switch (health) {
		case "healthy":
		case "unhealthy":
		case "starting":
			return health;
		default:
			return "unknown";
	}
}

// Health can outlive the running state. Only combine it with a live container.
export function cardStatus(r: Row) {
	if (r.state !== "running") return lifecycle(r.state);
	if (!r.health || r.health === "healthy") return "running";
	return healthCheck(r.health);
}
export function issue(r: Row) {
	const status = cardStatus(r);
	return status === "unhealthy" || status === "dead" || status === "restarting";
}
export function imageTag(ref: string) {
	const at = ref.indexOf("@");
	const name = at === -1 ? ref : ref.slice(0, at);
	if (/^sha256:[a-f0-9]{64}$/.test(name)) return "";
	const colon = name.lastIndexOf(":");
	return colon > name.lastIndexOf("/") ? name.slice(colon + 1) : "";
}
export function elapsed(r: Row, now: number) {
	if (
		r.state !== "running" ||
		!Number.isSafeInteger(now) ||
		!r.started ||
		!Number.isSafeInteger(r.started) ||
		r.started < Math.max(1, r.created ?? 0) ||
		r.started > now
	)
		return null;
	return Math.floor(now - r.started);
}
// Only a matching version in this active session can reuse a previous list.
export function acceptSnapshot(old: View | undefined, v: View): View {
	if (v.summary !== undefined)
		return { status: v.status, summary: counts(v.summary) };
	if (v.unchanged) {
		if (
			!old?.version ||
			old.version !== v.version ||
			!old.containers ||
			v.containers
		)
			throw new Error("Invalid inventory version");
		return { ...v, containers: old.containers };
	}
	const rows = v.containers;
	if (!Array.isArray(rows) || rows.length > 512)
		throw new Error("Invalid inventory");
	const ids = new Set<string>();
	const names = new Set<string>();
	for (const row of rows) {
		if (
			!row.id ||
			!row.name ||
			!row.state ||
			!row.image ||
			ids.has(row.id) ||
			names.has(row.name)
		)
			throw new Error("Invalid container");
		ids.add(row.id);
		names.add(row.name);
	}
	return v;
}

export function useSnapshot({ id, user, revoke }: Scope) {
	const [view, setView] = useState<View>();
	const [attempt, retry] = useState(0);
	useEffect(() => {
		if (attempt > 0) setView(undefined);
		let cache: View | undefined;
		let timer: ReturnType<typeof setTimeout>;
		let pending: AbortController | undefined;
		const cancel = () => {
			clearTimeout(timer);
			pending?.abort();
			pending = undefined;
		};
		async function refresh() {
			cancel();
			if (document.hidden) {
				cache = undefined;
				setView(undefined);
				return;
			}
			const task = new AbortController();
			pending = task;
			const timeout = setTimeout(() => task.abort(), 10000);
			try {
				const data = await read<View>(
					{ id, user, revoke },
					`version=${encodeURIComponent(cache?.version ?? "")}`,
					task.signal,
				);
				if (pending !== task || task.signal.aborted) throw new Error();
				if (data.status === "unavailable" || data.status === "pending") {
					cancel();
					cache = undefined;
					setView(undefined);
					revoke(true);
					return;
				}
				if (data.status === "disabled")
					throw new ApiError("Access unavailable", 200, undefined);
				if (data.status !== "ready") {
					cache = undefined;
					setView({
						status: ["offline", "stale", "error", "limit"].includes(data.status)
							? data.status
							: "failed",
					});
				} else {
					cache = acceptSnapshot(cache, data);
					setView(cache);
				}
			} catch (error) {
				if (pending !== task) return;
				cache = undefined;
				setView({ status: "failed" });
				if (
					error instanceof ApiError &&
					[200, 401, 403, 404].includes(error.status)
				) {
					cancel();
					revoke();
				}
			} finally {
				clearTimeout(timeout);
				if (pending === task) timer = setTimeout(refresh, 30000);
			}
		}
		void refresh();
		document.addEventListener("visibilitychange", refresh);
		const hide = () => {
			cancel();
			cache = undefined;
			setView(undefined);
		};
		const restore = (event: PageTransitionEvent) => {
			if (event.persisted && !pending) void refresh();
		};
		window.addEventListener("pagehide", hide);
		window.addEventListener("pageshow", restore);
		return () => {
			cancel();
			document.removeEventListener("visibilitychange", refresh);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("pageshow", restore);
		};
	}, [id, user, revoke, attempt]);
	return {
		view,
		retry: () => retry((x) => x + 1),
	};
}
