import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SortProvider } from "@/context/sort-provider";
import { StatusProvider } from "@/context/status-provider";
import type { WebSocketContextType } from "@/context/websocket-context";
import { WebSocketContext } from "@/context/websocket-context";
import { useStatus } from "@/hooks/use-status";
import Servers from "@/pages/Server";
import { createServer } from "@/test/fixtures";
import { renderWithProviders } from "@/test/utils";
import type { NezhaServer } from "@/types/nezha-api";

const apiMocks = vi.hoisted(() => ({
	fetchServerGroup: vi.fn(),
	fetchService: vi.fn(),
}));

vi.mock("@/lib/nezha-api", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/nezha-api")>("@/lib/nezha-api");
	return {
		...actual,
		fetchServerGroup: apiMocks.fetchServerGroup,
		fetchService: apiMocks.fetchService,
	};
});

vi.mock("@/components/GlobalMap", () => ({
	default: ({ serverList }: { serverList: NezhaServer[] }) => (
		<div data-testid="global-map">{serverList.length}</div>
	),
}));

vi.mock("@/components/GroupSwitch", () => ({
	default: ({
		tabs,
		setCurrentTab,
	}: {
		tabs: string[];
		setCurrentTab: (tab: string) => void;
	}) => (
		<div>
			{tabs.map((tab) => (
				<button
					key={tab}
					type="button"
					data-testid={`group-${tab}`}
					onClick={() => setCurrentTab(tab)}
				>
					{tab}
				</button>
			))}
		</div>
	),
}));

vi.mock("@/components/ServerOverview", () => ({
	default: ({
		offline,
		online,
		total,
	}: {
		offline: number;
		online: number;
		total: number;
	}) => (
		<div data-testid="server-overview">{`${total}:${online}:${offline}`}</div>
	),
}));

vi.mock("@/components/ServerCard", () => ({
	default: ({ serverInfo }: { serverInfo: NezhaServer }) => (
		<article data-testid="server-card">{serverInfo.name}</article>
	),
}));

vi.mock("@/components/ServerCardInline", () => ({
	default: ({ serverInfo }: { serverInfo: NezhaServer }) => (
		<article data-testid="server-card-inline">{serverInfo.name}</article>
	),
}));

vi.mock("@/components/ServiceTracker", () => ({
	ServiceTracker: ({ serverList }: { serverList: NezhaServer[] }) => (
		<div data-testid="service-tracker">{serverList.length}</div>
	),
}));

function StatusControl() {
	const { setStatus } = useStatus();

	return (
		<button type="button" onClick={() => setStatus("online")}>
			online-only
		</button>
	);
}

function renderServerPage(
	websocketValue: Partial<WebSocketContextType>,
	{
		backendError = null,
		withStatusControl = false,
		configurationLoading = false,
	}: {
		backendError?: Error | null;
		withStatusControl?: boolean;
		configurationLoading?: boolean;
	} = {},
) {
	const defaultWebsocketValue: WebSocketContextType = {
		lastData: null,
		connected: false,
		messageHistory: [],
		reconnect: vi.fn(),
		needReconnect: false,
		setNeedReconnect: vi.fn(),
	};

	return renderWithProviders(
		<SortProvider>
			<StatusProvider>
				<WebSocketContext.Provider
					value={{ ...defaultWebsocketValue, ...websocketValue }}
				>
					{withStatusControl && <StatusControl />}
					<Servers
						backendError={backendError}
						configurationLoading={configurationLoading}
					/>
				</WebSocketContext.Provider>
			</StatusProvider>
		</SortProvider>,
	);
}

function websocketPayload(servers: NezhaServer[]) {
	return {
		now: Date.parse("2025-01-01T00:00:20.000Z"),
		servers,
	};
}

describe("Servers page", () => {
	beforeEach(() => {
		apiMocks.fetchServerGroup.mockResolvedValue({
			success: true,
			data: [
				{
					group: {
						id: 1,
						created_at: "",
						updated_at: "",
						name: "Edge",
					},
					servers: [2],
				},
			],
		});
		apiMocks.fetchService.mockResolvedValue({
			success: true,
			data: {
				services: {},
				cycle_transfer_stats: {},
			},
		});
	});

	it("keeps cached servers visible during reconnection", () => {
		renderServerPage({
			connected: false,
			lastData: websocketPayload([
				createServer({ id: 1, name: "cached-server" }),
			]),
		});
		expect(screen.getByText("cached-server")).toBeInTheDocument();
		expect(screen.queryByRole("status")).not.toBeInTheDocument();
	});

	it("shows the home skeleton until configuration is initialized even if server data arrived", () => {
		renderServerPage(
			{
				connected: true,
				lastData: websocketPayload([
					createServer({ id: 1, name: "waiting-server" }),
				]),
			},
			{ configurationLoading: true },
		);
		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
		expect(screen.queryByText("waiting-server")).not.toBeInTheDocument();
	});

	it("keeps the same loading message before and after websocket connects", () => {
		const { rerender } = renderServerPage({
			connected: false,
			lastData: null,
		});

		expect(screen.getByText("Loading…")).toBeInTheDocument();

		rerender(
			<SortProvider>
				<StatusProvider>
					<WebSocketContext.Provider
						value={{
							lastData: null,
							connected: true,
							messageHistory: [],
							reconnect: vi.fn(),
							needReconnect: false,
							setNeedReconnect: vi.fn(),
						}}
					>
						<Servers />
					</WebSocketContext.Provider>
				</StatusProvider>
			</SortProvider>,
		);

		expect(screen.getByText("Loading…")).toBeInTheDocument();
	});

	it("renders a centered backend error instead of a 500 page", async () => {
		renderServerPage(
			{
				connected: false,
				lastData: null,
			},
			{ backendError: new Error("settings failed") },
		);

		expect(
			screen.getByText("error.backendUnavailableTitle"),
		).toBeInTheDocument();
		expect(
			screen.getByText("error.backendUnavailableDescription"),
		).toBeInTheDocument();
		expect(screen.getByText("settings failed")).toBeInTheDocument();
		expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
	});

	it("shows backend query errors while waiting for websocket data", async () => {
		apiMocks.fetchServerGroup.mockRejectedValue(new Error("group failed"));
		apiMocks.fetchService.mockRejectedValue(new Error("service failed"));

		renderServerPage({
			connected: false,
			lastData: null,
		});

		expect(
			await screen.findByText("error.backendUnavailableTitle"),
		).toBeInTheDocument();
		expect(screen.getByText("group failed")).toBeInTheDocument();
	});

	it("prompts guests to log in when the API returns ApiErrorUnauthorized", async () => {
		apiMocks.fetchServerGroup.mockRejectedValue(
			new Error("ApiErrorUnauthorized"),
		);

		renderServerPage({
			connected: false,
			lastData: null,
		});

		expect(
			await screen.findByText("error.loginRequiredTitle"),
		).toBeInTheDocument();
		expect(
			screen.getByText("error.loginRequiredDescription"),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "login" })).toHaveAttribute(
			"href",
			"/dashboard",
		);
		expect(
			screen.queryByText("error.backendUnavailableTitle"),
		).not.toBeInTheDocument();
		expect(screen.queryByText("ApiErrorUnauthorized")).not.toBeInTheDocument();
	});

	it("summarizes online and offline servers from websocket data", async () => {
		const online = createServer({ id: 1, name: "alpha" });
		const offline = createServer({
			id: 2,
			name: "beta",
			last_active: "2024-12-31T23:00:00.000Z",
		});

		renderServerPage({
			connected: true,
			lastData: websocketPayload([online, offline]),
		});

		expect(screen.getByTestId("server-overview")).toHaveTextContent("2:1:1");
		expect(screen.getAllByTestId("server-card")).toHaveLength(2);
		expect(screen.getByText("alpha")).toBeInTheDocument();
		expect(screen.getByText("beta")).toBeInTheDocument();

		await waitFor(() => {
			expect(apiMocks.fetchServerGroup).toHaveBeenCalled();
			expect(apiMocks.fetchService).toHaveBeenCalled();
		});
	});

	it("shows an empty state and hides controls when there are no servers", () => {
		const { container } = renderServerPage({
			connected: true,
			lastData: websocketPayload([]),
		});

		expect(screen.getByTestId("server-overview")).toHaveTextContent("0:0:0");
		expect(screen.getByText("info.noServers")).toBeInTheDocument();
		expect(
			container.querySelector(".server-overview-controls"),
		).not.toBeVisible();
		expect(screen.queryByTestId("server-card")).not.toBeInTheDocument();
		expect(screen.queryByTestId("global-map")).not.toBeInTheDocument();
		expect(screen.queryByTestId("service-tracker")).not.toBeInTheDocument();
	});

	it("shows a filtered empty state while keeping controls available", async () => {
		const offline = createServer({
			id: 1,
			name: "offline",
			last_active: "2024-12-31T23:00:00.000Z",
		});
		const user = userEvent.setup();

		const { container } = renderServerPage(
			{
				connected: true,
				lastData: websocketPayload([offline]),
			},
			{ withStatusControl: true },
		);

		await user.click(screen.getByRole("button", { name: "online-only" }));

		expect(screen.getByText("info.noMatchingServers")).toBeInTheDocument();
		expect(container.querySelector(".server-overview-controls")).not.toBeNull();
		expect(screen.queryByTestId("server-card")).not.toBeInTheDocument();
	});

	it("filters servers by selected group", async () => {
		const online = createServer({ id: 1, name: "alpha" });
		const offline = createServer({
			id: 2,
			name: "beta",
			last_active: "2024-12-31T23:00:00.000Z",
		});
		const user = userEvent.setup();

		renderServerPage({
			connected: true,
			lastData: websocketPayload([online, offline]),
		});

		await user.click(await screen.findByTestId("group-Edge"));

		expect(screen.queryByText("alpha")).not.toBeInTheDocument();
		expect(screen.getByText("beta")).toBeInTheDocument();
		expect(sessionStorage.getItem("selectedGroup")).toBe("Edge");
	});

	it("sorts server cards by selected metrics and direction", async () => {
		const lowCpu = createServer({
			id: 1,
			name: "alpha",
			state: { cpu: 10 },
		});
		const highCpu = createServer({
			id: 2,
			name: "beta",
			state: { cpu: 90 },
		});
		const user = userEvent.setup();

		renderServerPage({
			connected: true,
			lastData: websocketPayload([lowCpu, highCpu]),
		});

		await user.selectOptions(screen.getByLabelText("Sort metric"), "cpu");
		expect(screen.getAllByTestId("server-card")[0]).toHaveTextContent("beta");

		await user.click(screen.getByLabelText("Toggle sort direction"));
		expect(screen.getAllByTestId("server-card")[0]).toHaveTextContent("alpha");
	});

	it("keeps name sorting independent from online status", async () => {
		const onlineAlpha = createServer({
			id: 1,
			name: "alpha",
		});
		const offlineZeta = createServer({
			id: 2,
			name: "zeta",
			last_active: "2024-12-31T23:00:00.000Z",
		});
		const user = userEvent.setup();

		renderServerPage({
			connected: true,
			lastData: websocketPayload([onlineAlpha, offlineZeta]),
		});

		expect(screen.getByLabelText("Toggle sort direction")).toBeDisabled();

		await user.selectOptions(screen.getByLabelText("Sort metric"), "name");

		expect(screen.getAllByTestId("server-card")[0]).toHaveTextContent("zeta");

		await user.click(screen.getByLabelText("Toggle sort direction"));
		expect(screen.getAllByTestId("server-card")[0]).toHaveTextContent("alpha");
	});

	it("sorts by system even when a platform value is missing", async () => {
		const missingPlatform = createServer({
			id: 1,
			name: "alpha",
			host: { platform: undefined },
		});
		const linux = createServer({
			id: 2,
			name: "beta",
			host: { platform: "linux" },
		});
		const user = userEvent.setup();

		renderServerPage({
			connected: true,
			lastData: websocketPayload([missingPlatform, linux]),
		});

		await user.selectOptions(screen.getByLabelText("Sort metric"), "system");

		const cards = screen.getAllByTestId("server-card");
		expect(cards).toHaveLength(2);
		expect(cards[0]).toHaveTextContent("beta");
		expect(cards[1]).toHaveTextContent("alpha");
	});

	it("restores the saved main page scroll position after data is ready", async () => {
		const scrollTo = vi.fn();
		vi.stubGlobal("scrollTo", scrollTo);
		vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
			callback(0);
			return 0;
		});
		sessionStorage.setItem("fromMainPage", "true");
		sessionStorage.setItem("scrollPosition", "345");

		renderServerPage({
			connected: true,
			lastData: websocketPayload([createServer({ id: 1, name: "alpha" })]),
		});

		await waitFor(() => {
			expect(scrollTo).toHaveBeenCalledWith({
				top: 345,
				left: 0,
				behavior: "auto",
			});
		});
	});

	it("waits for configuration and the rendered list before restoring scroll exactly once", () => {
		const scrollTo = vi.fn(() => {
			expect(screen.getByText("scroll-target-server")).toBeInTheDocument();
			expect(screen.queryByRole("status")).not.toBeInTheDocument();
		});
		vi.stubGlobal("scrollTo", scrollTo);
		vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
			callback(0);
			return 0;
		});
		sessionStorage.setItem("fromMainPage", "true");
		sessionStorage.setItem("scrollPosition", "1200");
		const data = websocketPayload([
			createServer({ id: 1, name: "scroll-target-server" }),
		]);
		function Page({
			loading,
			payload = data,
		}: {
			loading: boolean;
			payload?: typeof data;
		}) {
			return (
				<SortProvider>
					<StatusProvider>
						<WebSocketContext.Provider
							value={{
								connected: true,
								lastData: payload,
								messageHistory: [],
								reconnect: vi.fn(),
								needReconnect: false,
								setNeedReconnect: vi.fn(),
							}}
						>
							<Servers configurationLoading={loading} />
						</WebSocketContext.Provider>
					</StatusProvider>
				</SortProvider>
			);
		}
		const { rerender } = renderWithProviders(<Page loading />);
		expect(screen.getByRole("status")).toBeInTheDocument();
		expect(scrollTo).not.toHaveBeenCalled();
		rerender(<Page loading={false} />);
		expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
			top: 1200,
			left: 0,
			behavior: "auto",
		});
		rerender(
			<Page loading={false} payload={{ ...data, now: data.now + 1000 }} />,
		);
		expect(scrollTo).toHaveBeenCalledTimes(1);
	});

	it("does not restore stale scroll positions without a main page origin", () => {
		const scrollTo = vi.fn();
		vi.stubGlobal("scrollTo", scrollTo);
		vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
			callback(0);
			return 0;
		});
		sessionStorage.setItem("scrollPosition", "345");

		renderServerPage({
			connected: true,
			lastData: websocketPayload([createServer({ id: 1, name: "alpha" })]),
		});

		expect(scrollTo).not.toHaveBeenCalledWith({
			top: 345,
			left: 0,
			behavior: "auto",
		});
	});

	it("renders every card in large server lists without virtualization", () => {
		const servers = Array.from({ length: 2000 }, (_, index) =>
			createServer({ id: index + 1, name: `server-${index + 1}` }),
		);

		renderServerPage({
			connected: true,
			lastData: websocketPayload(servers),
		});

		expect(screen.getByTestId("server-overview")).toHaveTextContent(
			"2000:2000:0",
		);
		expect(screen.getAllByTestId("server-card")).toHaveLength(2000);
	});

	it.each([
		{},
		null,
		undefined,
	])("supports cycle traffic with services %j and respects the display preference", async (services) => {
		apiMocks.fetchService.mockResolvedValue({
			success: true,
			data: {
				services,
				cycle_transfer_stats: {
					monthly: { name: "Monthly", transfer: { "1": 1024 } },
				},
			},
		});
		localStorage.setItem("showServices", "1");
		const user = userEvent.setup();
		const { container, queryClient } = renderServerPage({
			connected: true,
			lastData: websocketPayload([createServer({ id: 1 })]),
		});
		expect(await screen.findByTestId("service-tracker")).toHaveTextContent("1");

		queryClient.setQueryData(["service"], {
			success: true,
			data: { services, cycle_transfer_stats: {} },
		});
		await waitFor(() => {
			expect(screen.queryByTestId("service-tracker")).not.toBeInTheDocument();
		});
		expect(
			container.querySelectorAll(".server-overview-controls section > button"),
		).toHaveLength(2);
		expect(localStorage.getItem("showServices")).toBe("1");

		await queryClient.refetchQueries({ queryKey: ["service"] });
		expect(await screen.findByTestId("service-tracker")).toHaveTextContent("1");
		const controls = container.querySelectorAll(
			".server-overview-controls section > button",
		);
		expect(controls).toHaveLength(3);
		await user.click(controls[1]);
		expect(screen.queryByTestId("service-tracker")).not.toBeInTheDocument();
		expect(localStorage.getItem("showServices")).toBe("0");
	});

	it("toggles map and service tracker controls when service data exists", async () => {
		apiMocks.fetchService.mockResolvedValue({
			success: true,
			data: {
				services: {
					http: {
						service_name: "HTTP",
						current_up: 1,
						current_down: 0,
						total_up: 1,
						total_down: 0,
						delay: [10],
						up: [1],
						down: [0],
					},
				},
				cycle_transfer_stats: {},
			},
		});
		const user = userEvent.setup();
		const online = createServer({ id: 1, name: "alpha" });
		const offline = createServer({
			id: 2,
			name: "beta",
			last_active: "2024-12-31T23:00:00.000Z",
		});

		const { container } = renderServerPage({
			connected: true,
			lastData: websocketPayload([online, offline]),
		});

		await waitFor(() => {
			expect(apiMocks.fetchService).toHaveBeenCalled();
			expect(
				container.querySelectorAll(
					".server-overview-controls section > button",
				),
			).toHaveLength(3);
		});

		const controls = container.querySelectorAll(
			".server-overview-controls section > button",
		);
		await user.click(controls[0]);
		expect(screen.getByTestId("global-map")).toHaveTextContent("2");
		expect(localStorage.getItem("showMap")).toBe("1");

		await user.click(controls[1]);
		expect(screen.getByTestId("service-tracker")).toHaveTextContent("2");
		expect(localStorage.getItem("showServices")).toBe("1");
	});

	it("does not enable inline cards from storage on mobile widths", () => {
		localStorage.setItem("inline", "1");
		Object.defineProperty(window, "innerWidth", {
			configurable: true,
			value: 500,
		});
		const online = createServer({ id: 1, name: "alpha" });

		renderServerPage({
			connected: true,
			lastData: websocketPayload([online]),
		});

		expect(screen.getByTestId("server-card")).toHaveTextContent("alpha");
		expect(screen.queryByTestId("server-card-inline")).not.toBeInTheDocument();
	});

	it("applies external status filters and inline card preferences", async () => {
		localStorage.setItem("inline", "1");
		Object.defineProperty(window, "innerWidth", {
			configurable: true,
			value: 1024,
		});
		const online = createServer({ id: 1, name: "alpha" });
		const offline = createServer({
			id: 2,
			name: "beta",
			last_active: "2024-12-31T23:00:00.000Z",
		});
		const user = userEvent.setup();

		renderServerPage(
			{
				connected: true,
				lastData: websocketPayload([online, offline]),
			},
			{ withStatusControl: true },
		);

		await waitFor(() => {
			expect(screen.getAllByTestId("server-card-inline")).toHaveLength(2);
		});

		await user.click(screen.getByRole("button", { name: "online-only" }));

		expect(screen.getAllByTestId("server-card-inline")).toHaveLength(1);
		expect(screen.getByText("alpha")).toBeInTheDocument();
		expect(screen.queryByText("beta")).not.toBeInTheDocument();
	});
});
