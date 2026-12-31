import { QueryClientContext } from "@tanstack/react-query";
import i18n from "i18next";
import {
	useCallback,
	useContext,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";
import RetryableLazy from "@/components/RetryableLazy";
import { ApiError, requestJson } from "@/lib/http";
import type { LoginUserResponse } from "@/types/nezha-api";
import { inventory } from "./keys";

const load = () => import("./Containers");
export const dock = "Containers";
function register() {
	for (const [lang, label] of [
		["zh-CN", "容器"],
		["zh-TW", "容器"],
		["en-US", "Containers"],
	])
		i18n.addResource(lang, "translation", "tabSwitch.Containers", label);
}
if (i18n.isInitialized) register();
else i18n.on("initialized", register);

export type Scope = { id: string; user: string; revoke: () => void };
export async function read<T>(
	scope: Scope,
	query: string,
	signal: AbortSignal,
) {
	const r = await requestJson<{ success: boolean; data: T }>(
		`/api/v1/server/${scope.id}/containers/tab?${query}`,
		{
			signal,
			cache: "no-store",
			credentials: "same-origin",
			redirect: "error",
			headers: { "X-Nezha-User": scope.user },
		},
	);
	if (!r.success || !r.data)
		throw new ApiError("Invalid response", 200, undefined);
	return inventory(r.data, scope.user === "0");
}
type Setting = { data: { config: { docker_visibility?: string } } };

// Observe existing queries without creating an observer that refetches either one.
export function useDockerTab(
	id: string | undefined,
	current: string,
	select: (tab: string) => void,
) {
	const cache = useContext(QueryClientContext)?.getQueryCache();
	const subscribe = useCallback(
		(notify: () => void) => cache?.subscribe(notify) ?? (() => {}),
		[cache],
	);
	const key = useSyncExternalStore(subscribe, () => {
		if (!cache || !id || !/^[1-9]\d*$/.test(id)) return "";
		const setting = cache.find<Setting>({ queryKey: ["setting"] })?.state;
		const auth = cache.find<LoginUserResponse>({
			queryKey: ["login-user"],
		})?.state;
		const config = setting?.data?.data?.config;
		const user = auth?.status === "success" ? auth.data?.data?.id : undefined;
		const mode = config?.docker_visibility;
		if (
			setting?.status !== "success" ||
			!(mode === "public" || (mode === "authorized" && user))
		)
			return "";
		return `${user || 0}/${id}/${mode}`;
	});
	const [grant, setGrant] = useState("");
	const active = !!key && key === grant;
	const revoke = useCallback(() => setGrant(""), []);
	useEffect(() => {
		if (current === dock && !active) select("Detail");
	}, [active, current, select]);
	useEffect(() => {
		setGrant("");
		if (!key || !id) return;
		let req: AbortController | undefined;
		let granted = false;
		const probe = async () => {
			if (document.hidden) return;
			req?.abort();
			const task = new AbortController();
			req = task;
			const timer = setTimeout(() => task.abort(), 10000);
			try {
				const r = await read<{ status: string }>(
					{ id, user: key.split("/")[0], revoke },
					"probe=1",
					task.signal,
				);
				if (
					req === task &&
					!task.signal.aborted &&
					["ready", "stale", "error"].includes(r.status)
				) {
					granted = true;
					setGrant(key);
				}
			} catch {
				/* Old panels and unavailable nodes have no entry. */
			} finally {
				clearTimeout(timer);
				if (req === task) req = undefined;
			}
		};
		const channel =
			typeof BroadcastChannel !== "undefined"
				? new BroadcastChannel("nezha-docker-scope")
				: null;
		const reset = () => {
			granted = false;
			req?.abort();
			req = undefined;
			setGrant("");
		};
		if (channel) channel.onmessage = reset;
		window.addEventListener("pagehide", reset);
		const restore = (e: PageTransitionEvent) => {
			if (e.persisted) void probe();
		};
		window.addEventListener("pageshow", restore);
		void probe();
		const visible = () => {
			if (!document.hidden && !granted && !req) void probe();
		};
		document.addEventListener("visibilitychange", visible);
		window.addEventListener("online", visible);
		return () => {
			channel?.close();
			window.removeEventListener("pagehide", reset);
			window.removeEventListener("pageshow", restore);
			document.removeEventListener("visibilitychange", visible);
			window.removeEventListener("online", visible);
			req?.abort();
			req = undefined;
		};
	}, [key, id, revoke]);
	return active && id ? { id, user: key.split("/")[0], revoke } : null;
}

export function DockerSection({ scope }: { scope: Scope }) {
	return (
		<RetryableLazy
			load={load}
			componentProps={scope}
			fallback={<div role="status">…</div>}
			key={scope.user + "/" + scope.id}
			resetKey={scope.id}
		/>
	);
}
