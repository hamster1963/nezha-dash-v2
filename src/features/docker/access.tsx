import { QueryClientContext } from "@tanstack/react-query";
import i18n from "i18next";
import {
	useCallback,
	useContext,
	useEffect,
	useEffectEvent,
	useRef,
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

export type Scope = {
	id: string;
	user: string;
	revoke: (temporary?: boolean) => void;
};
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

// Observe existing queries and refresh both after cross-window access changes.
export function useDockerTab(
	id: string | undefined,
	current: string,
	select: (tab: string) => void,
) {
	const client = useContext(QueryClientContext);
	const cache = client?.getQueryCache();
	const [revision, setRevision] = useState(0);
	const subscribe = useCallback(
		(notify: () => void) => cache?.subscribe(notify) ?? (() => {}),
		[cache],
	);
	const identity = useSyncExternalStore(subscribe, () => {
		if (!cache || !id || !/^[1-9]\d*$/.test(id)) return "";
		const setting = cache.find<Setting>({ queryKey: ["setting"] })?.state;
		const auth = cache.find<LoginUserResponse>({
			queryKey: ["login-user"],
		})?.state;
		const mode = setting?.data?.data?.config?.docker_visibility;
		if (
			setting?.status === "success" &&
			mode !== "public" &&
			mode !== "authorized"
		)
			return "";
		if (setting?.status === "error" || auth?.status === "error") return "retry";
		if (setting?.status !== "success" || auth?.status !== "success")
			return null;
		const user = auth.data?.data?.id;
		if (mode !== "public" && !user) return "";
		return `${user || 0}/${id}/${mode}`;
	});
	const key =
		identity && identity !== "retry" && revision >= 0
			? `${identity}/${revision}`
			: "";
	const [grant, setGrant] = useState<{ key: string; scope: Scope }>();
	const scope = grant?.key === key ? grant.scope : null;
	useEffect(() => {
		if (!client || typeof BroadcastChannel === "undefined") return;
		const channel = new BroadcastChannel("nezha-docker-scope");
		let latest = 0;
		channel.onmessage = async () => {
			const current = ++latest;
			setGrant(undefined);
			setRevision(-1);
			await Promise.all([
				client.invalidateQueries({ queryKey: ["setting"] }),
				client.invalidateQueries({ queryKey: ["login-user"] }),
			]);
			if (current === latest) setRevision(current);
		};
		return () => {
			latest++;
			channel.close();
		};
	}, [client]);
	const hasGrant = useEffectEvent(() => !!scope);
	const leave = useEffectEvent(() => {
		if (current === dock) select("Detail");
	});
	const previousUser = useRef("");
	useEffect(() => {
		if (identity === "retry") {
			// Retry only failed queries. A cached profile is not proof of access.
			const timer = setInterval(() => {
				if (document.hidden) return;
				void client?.refetchQueries(
					{
						predicate: (q) =>
							q.state.status === "error" &&
							(q.queryKey[0] === "setting" || q.queryKey[0] === "login-user"),
					},
					{ cancelRefetch: false },
				);
			}, 10000);
			return () => clearInterval(timer);
		}
		if (identity === null) return;
		const user = identity.split("/")[0];
		if (!identity || (previousUser.current && previousUser.current !== user))
			leave();
		previousUser.current = user;
	}, [identity, client]);
	useEffect(() => {
		setGrant(undefined);
		if (!key || !id) return;
		let req: AbortController | undefined;
		let denied = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const cancel = () => {
			clearTimeout(timer);
			req?.abort();
			req = undefined;
		};
		const revoke = (temporary = false) => {
			cancel();
			setGrant(undefined);
			if (!temporary) {
				denied = true;
				leave();
			} else if (!document.hidden) timer = setTimeout(probe, 10000);
		};
		const scope = { id, user: key.split("/")[0], revoke };
		const probe = async () => {
			if (denied || document.hidden || req) return;
			clearTimeout(timer);
			const task = new AbortController();
			req = task;
			const timeout = setTimeout(() => task.abort(), 10000);
			try {
				const r = await read<{ status: string }>(scope, "probe=1", task.signal);
				if (req !== task || task.signal.aborted || document.hidden) return;
				if (["ready", "stale", "error", "limit"].includes(r.status))
					setGrant({ key, scope });
				else revoke(["pending", "unavailable", "offline"].includes(r.status));
			} catch (error) {
				if (req !== task) return;
				const terminal =
					error instanceof ApiError &&
					[200, 401, 403, 404].includes(error.status);
				revoke(!terminal);
			} finally {
				clearTimeout(timeout);
				if (req === task) req = undefined;
			}
		};
		const reset = () => {
			cancel();
			setGrant(undefined);
		};
		window.addEventListener("pagehide", reset);
		const restore = (e: PageTransitionEvent) => {
			if (e.persisted) void probe();
		};
		window.addEventListener("pageshow", restore);
		void probe();
		const visible = () => {
			if (!hasGrant()) void probe();
		};
		document.addEventListener("visibilitychange", visible);
		window.addEventListener("online", visible);
		return () => {
			window.removeEventListener("pagehide", reset);
			window.removeEventListener("pageshow", restore);
			document.removeEventListener("visibilitychange", visible);
			window.removeEventListener("online", visible);
			cancel();
		};
	}, [key, id]);
	return scope;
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
