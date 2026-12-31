import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { expect, it, vi } from "vitest";
import { useDockerTab } from "@/features/docker/access";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http", () => ({ requestJson: request }));

const setting = (docker_visibility: string) => ({
	data: { config: { docker_visibility } },
});
const ready = { success: true, data: { q: "ready" } };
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
