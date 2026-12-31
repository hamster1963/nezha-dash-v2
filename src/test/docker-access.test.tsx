import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { type Scope, useDockerTab } from "@/features/docker/access";
import { useSnapshot } from "@/features/docker/snapshot";
import { ApiError } from "@/lib/http";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http", async (original) => ({
	...(await original<typeof import("@/lib/http")>()),
	requestJson: request,
}));
afterEach(() => {
	request.mockReset();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const setting = (docker_visibility: string) => ({
	data: { config: { docker_visibility } },
});
const ready = { success: true, data: { status: "ready" } };
const full = {
	success: true,
	data: {
		status: "ready",
		containers: [{ id: "id", name: "web", image: "image", state: "running" }],
	},
};
function mount(visible = true) {
	const client = new QueryClient();
	request.mockClear();
	if (visible) client.setQueryData(["setting"], setting("authorized"));
	client.setQueryData(["login-user"], { data: { id: 7 } });
	const select = vi.fn();
	const hook = renderHook((id: string) => useDockerTab(id, "Detail", select), {
		initialProps: "1",
		wrapper: ({ children }: PropsWithChildren) => (
			<QueryClientProvider client={client}>{children}</QueryClientProvider>
		),
	});
	return { ...hook, client };
}

it.each([
	"online",
	"visibilitychange",
])("retries after %s without polling or duplicate probes", async (event) => {
	request.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(ready);
	const hook = mount();
	await act(async () => {});
	expect(hook.result.current).toBeNull();
	const resume = () =>
		(event === "online" ? window : document).dispatchEvent(new Event(event));
	await act(async () => {
		resume();
		resume();
	});
	expect(hook.result.current?.id).toBe("1");
	await act(async () => {
		resume();
	});
	expect(request).toHaveBeenCalledTimes(2);
});

it("discards old replies after navigation or revoked access", async () => {
	let resolve!: (value: typeof ready) => void;
	const pending = new Promise<typeof ready>((done) => {
		resolve = done;
	});
	request.mockReturnValueOnce(pending).mockResolvedValue(ready);
	const hook = mount();
	hook.rerender("2");
	await waitFor(() => expect(hook.result.current?.id).toBe("2"));
	await act(async () => resolve(ready));
	expect(hook.result.current?.id).toBe("2");
	await act(async () => {
		hook.client.setQueryData(["login-user"], { data: null });
	});
	expect(hook.result.current).toBeNull();
	window.dispatchEvent(new Event("online"));
	expect(request).toHaveBeenCalledTimes(2);
});

it("does not probe an old or hidden dashboard", async () => {
	const hook = mount(false);
	await act(async () => {
		hook.client.setQueryData(["setting"], setting("hidden"));
	});
	expect(hook.result.current).toBeNull();
	expect(request).not.toHaveBeenCalled();
});

const tick = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});

it.each([
	"unavailable",
	"pending",
])("recovers after %s only after a fresh probe", async (status) => {
	vi.useFakeTimers();
	request
		.mockResolvedValueOnce(ready)
		.mockResolvedValueOnce(full)
		.mockResolvedValueOnce({ success: true, data: { status } })
		.mockResolvedValueOnce({ success: true, data: { status } })
		.mockResolvedValueOnce({ success: true, data: { status: "offline" } })
		.mockResolvedValueOnce(ready);
	const hook = mount();
	await tick(0);
	const scope = hook.result.current as Scope;
	const snapshot = renderHook(() => useSnapshot(scope));
	await tick(0);
	expect(snapshot.result.current.view?.containers?.[0].name).toBe("web");
	await tick(30000);
	expect(hook.result.current).toBeNull();
	expect(snapshot.result.current.view?.containers).toBeUndefined();
	snapshot.unmount();
	await tick(10000);
	expect(hook.result.current).toBeNull();
	await tick(10000);
	expect(hook.result.current).toBeNull();
	await tick(10000);
	expect(hook.result.current?.id).toBe("1");
	expect(request.mock.calls.slice(3).map(([url]) => url)).toEqual(
		Array(3).fill("/api/v1/server/1/containers/tab?probe=1"),
	);
});

it("clears prior rows on denial even when an older request arrives late", async () => {
	vi.useFakeTimers();
	let resolve!: (v: typeof full) => void;
	request
		.mockResolvedValueOnce(ready)
		.mockResolvedValueOnce(full)
		.mockReturnValueOnce(
			new Promise((done) => {
				resolve = done;
			}),
		)
		.mockRejectedValueOnce(new ApiError("Forbidden", 403, undefined));
	const hook = mount();
	await tick(0);
	const scope = hook.result.current as Scope;
	const snapshot = renderHook(() => useSnapshot(scope));
	await tick(0);
	expect(snapshot.result.current.view?.containers).toHaveLength(1);
	await tick(30000);
	await act(async () => {
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await act(async () => resolve(full));
	await tick(60000);
	expect(hook.result.current).toBeNull();
	expect(snapshot.result.current.view?.containers).toBeUndefined();
	expect(request).toHaveBeenCalledTimes(4);
});
