import {
	ArrowRight,
	Box,
	Boxes,
	Check,
	ChevronDown,
	Clock3,
	Copy,
	Info,
	Network,
	Waypoints,
} from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/ui/card";
import type { Scope } from "./access";
import s from "./cards.module.css";
import {
	cardStatus,
	elapsed,
	healthCheck,
	imageTag,
	issue,
	lifecycle,
	type Row,
	useSnapshot,
} from "./snapshot";

const messages: Record<string, [string, string]> = {
	all: ["全部", "All"],
	overview: ["容器概览", "Container overview"],
	ratio: ["运行占比", "Running"],
	overlap: [
		"异常单独统计，可能包含运行中的容器。",
		"Issues can include running containers.",
	],
	details: ["容器信息", "Container info"],
	full: ["名称与镜像", "Name and image"],
	image: ["镜像", "Image"],
	more: ["显示完整 ID", "Show full ID"],
	copy: ["复制完整 ID", "Copy full ID"],
	copied: ["已复制", "Copied"],
	hostPort: ["主机地址与端口", "Host address and port"],
	target: ["容器端口", "Container port"],
	showPorts: ["查看全部端口", "Show all ports"],
	less: ["收起端口", "Show fewer ports"],
	unpublished: ["无端口映射", "No port bindings"],
	noMatch: ["没有符合条件的容器", "No matching containers"],
	running: ["运行中", "Running"],
	exited: ["已停止", "Stopped"],
	created: ["已创建", "Created"],
	paused: ["已暂停", "Paused"],
	restarting: ["重启中", "Restarting"],
	dead: ["异常退出", "Dead"],
	removing: ["移除中", "Removing"],
	healthy: ["健康", "Healthy"],
	unhealthy: ["健康检查失败", "Unhealthy"],
	starting: ["启动中", "Starting"],
	checking: ["检查中", "Checking"],
	lastHealth: ["上次上报的健康检查", "Last reported health check"],
	unknown: ["未知", "Unknown"],
	name: ["容器", "Container"],
	tag: ["标签", "Tag"],
	state: ["运行状态", "State"],
	health: ["健康检查", "Health"],
	network: ["网络模式", "Network mode"],
	published: ["已发布", "Published"],
	issues: ["异常", "Issues"],
	bindings: ["端口映射", "Port bindings"],
	exposed: ["仅声明", "Exposed only"],
	limit: ["超出上报上限", "Limit exceeded"],
	missing: ["未上报", "Not reported"],
	born: ["创建时间", "Created at"],
	duration: ["已运行", "Up"],
	start: ["最近启动", "Started at"],
	loading: ["正在读取容器…", "Loading containers…"],
	empty: ["此服务器暂无容器", "No containers on this server"],
	failed: ["容器清单加载失败", "Could not load containers"],
	retry: ["重试", "Retry"],
	offline: ["服务器已离线", "Server offline"],
	stale: ["采集数据已过期", "Snapshot expired"],
	error: ["容器采集暂不可用", "Collector unavailable"],
};

function useLabels() {
	const { i18n } = useTranslation();
	const zh = i18n.language.startsWith("zh");
	const t = (key: string) => (messages[key] ?? messages.unknown)[zh ? 0 : 1];
	return { zh, t };
}

function Overview({ counts }: { counts: number[] }) {
	const { t, zh } = useLabels();
	const [total, running, , issues] = counts;
	const ratio = total ? Math.min(1, running / total) : 0;
	const percent = total
		? new Intl.NumberFormat(zh ? "zh-CN" : "en-US", {
				style: "percent",
				maximumFractionDigits: 1,
			}).format(ratio)
		: "—";
	return (
		<Card className={s.overview} role="region" aria-label={t("overview")}>
			<div className="flex items-center gap-2 border-b border-border/70 pb-4 max-md:col-span-full max-md:pb-3.5">
				<Boxes size={19} aria-hidden />
				<h2 className="text-base font-[550]">{t("overview")}</h2>
				<span className="ml-auto text-[13px] text-muted-foreground">
					{zh ? `共 ${total} 个` : `${total} total`}
				</span>
			</div>
			<div className="relative m-auto flex aspect-square w-full max-w-[132px] flex-col items-center justify-center gap-0.5 md:col-start-1 md:row-start-1 md:row-end-3 md:max-w-[142px]">
				<svg
					className="absolute inset-0 size-full"
					viewBox="0 0 120 120"
					fill="none"
					strokeWidth="7"
					aria-hidden
				>
					<circle
						cx="60"
						cy="60"
						r="54"
						className="stroke-stone-100 dark:stroke-stone-800"
					/>
					{running > 0 && (
						<circle
							cx="60"
							cy="60"
							r="54"
							pathLength="100"
							transform="rotate(-90 60 60)"
							strokeDasharray={`${ratio * 100} 100`}
							className="stroke-green-500"
						/>
					)}
				</svg>
				<strong className="text-lg leading-tight font-[550] tracking-tight min-[371px]:text-[21px] md:text-2xl">
					{percent}
				</strong>
				<span className="text-xs text-muted-foreground min-[371px]:text-[13px]">
					{t("ratio")}
				</span>
			</div>
			<dl className="flex flex-col gap-2.5 md:grid md:grid-cols-3 md:gap-0 md:divide-x md:divide-border/70">
				{["running", "exited", "issues"].map((key, i) => (
					<div
						key={key}
						className="flex items-center justify-between gap-1 md:grid md:justify-items-center md:justify-normal"
						data-tone={i === 0 ? "green" : i === 2 && issues ? "red" : "grey"}
					>
						<dt className="flex items-center gap-1.5 text-xs text-muted-foreground min-[371px]:text-[13px]">
							<i />
							{t(key)}
						</dt>
						<dd className="text-[19px] leading-tight font-medium md:text-2xl">
							{counts[i + 1]}
						</dd>
					</div>
				))}
			</dl>
			{issues > 0 && (
				<p className="col-span-full flex items-center justify-center gap-1.5 border-t border-border/70 pt-3.5 text-xs text-muted-foreground">
					<Info className="shrink-0" size={14} />
					{t("overlap")}
				</p>
			)}
		</Card>
	);
}

function Identifier({ id }: { id: string }) {
	const { t } = useLabels();
	const [show, setShow] = useState(false);
	const [done, setDone] = useState(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(id);
			setDone(true);
			setTimeout(() => setDone(false), 1800);
		} catch {
			setShow(true);
		}
	}
	return (
		<div className="flex items-center justify-end gap-0.5">
			<button
				type="button"
				className="min-w-0 text-right wrap-anywhere hover:underline"
				aria-label={t("more")}
				aria-expanded={show}
				onClick={() => setShow(!show)}
			>
				<code>{show || id.length <= 12 ? id : `${id.slice(0, 12)}…`}</code>
			</button>
			<button
				type="button"
				className="flex-none p-[5px] text-muted-foreground hover:text-inherit max-md:-my-1 max-md:p-2"
				title={t("copy")}
				aria-label={done ? t("copied") : t("copy")}
				onClick={copy}
			>
				{done ? (
					<Check size={14} className="text-green-600" />
				) : (
					<Copy size={14} />
				)}
			</button>
		</div>
	);
}

function Ports({ row }: { row: Row }) {
	const { t, zh } = useLabels();
	const [all, setAll] = useState(false);
	const { ports } = row;
	const limit = ports === "limit";
	const list = Array.isArray(ports) ? ports : [];
	return (
		<section className={s.ports}>
			<h3>
				<Waypoints aria-hidden size={16} />
				{t("bindings")}
				{Array.isArray(ports) && (
					<span>
						{t("published")} {ports.filter((p) => p.PublicPort).length}
						{zh ? " 条" : ""}
					</span>
				)}
			</h3>
			{!list.length ? (
				<p>{t(limit ? "limit" : ports ? "unpublished" : "missing")}</p>
			) : (
				<>
					<div
						className={`${s.map} divide-y divide-border/70 rounded-[10px] bg-muted/60 px-2 py-[3px] min-[371px]:px-3`}
					>
						<div>
							<span>{t("hostPort")}</span>
							<span>{t("target")}</span>
						</div>
						{list.slice(0, all ? undefined : 4).map((p, i) => (
							<div
								key={[p.IP, p.PublicPort, p.PrivatePort, p.Type, i].join("/")}
							>
								{p.PublicPort ? (
									<>
										<code>
											{p.IP?.includes(":") ? `[${p.IP}]` : p.IP || t("missing")}
											:<b>{p.PublicPort}</b>
										</code>
										<ArrowRight size={14} aria-hidden />
									</>
								) : (
									<span>{t("exposed")}</span>
								)}
								<code>
									<b>{p.PrivatePort}</b>/{p.Type}
								</code>
							</div>
						))}
					</div>
					{list.length > 4 && (
						<button
							type="button"
							className="pt-2.5 text-xs text-muted-foreground underline underline-offset-[3px]"
							aria-expanded={all}
							onClick={() => setAll(!all)}
						>
							{all ? t("less") : `${t("showPorts")} (${list.length})`}
						</button>
					)}
				</>
			)}
		</section>
	);
}

function Panel({
	row: r,
	now,
	compact,
}: {
	row: Row;
	now?: number;
	compact: boolean;
}) {
	const { t, zh } = useLabels();
	const date = (x?: number) =>
		x && x > 0 && x <= (now ?? Date.now() / 1000)
			? new Date(x * 1000).toLocaleString(zh ? "zh-CN" : "en-US", {
					hour12: false,
				})
			: null;
	const started = now && elapsed(r, now) !== null ? date(r.started) : null;
	const health = healthCheck(r.health);
	const status = cardStatus(r);
	const fields = [
		[t("state"), status !== lifecycle(r.state) && t(lifecycle(r.state))],
		[
			t(r.state === "running" ? "health" : "lastHealth"),
			r.health &&
				status !== health &&
				t(health === "starting" ? "checking" : health),
		],
		[
			t("network"),
			(compact || started || (r.network_mode?.length ?? 0) > 20) &&
				(r.network_mode || t("missing")),
		],
		[t("born"), date(r.created)],
		[t("start"), started],
	];
	const missing = [
		!r.health && t("health"),
		!date(r.created) && t("born"),
		r.state === "running" && !started && t("start"),
	].filter(Boolean);
	return (
		<>
			<section className={s.info}>
				<h3>
					<Box size={16} aria-hidden />
					{t("details")}
				</h3>
				<dl>
					{fields.map(([key, value]) =>
						value ? (
							<div key={String(key)}>
								<dt>{key}</dt>
								<dd>{value}</dd>
							</div>
						) : null,
					)}
					<div>
						<dt>ID</dt>
						<dd>
							<Identifier id={r.id} />
						</dd>
					</div>
				</dl>
				<details className="mt-1.5 wrap-anywhere">
					<summary className="w-fit cursor-pointer py-1 text-xs text-muted-foreground">
						{t("full")}
					</summary>
					<dl className="py-2">
						<div>
							<dt>{t("name")}</dt>
							<dd>{r.name}</dd>
						</div>
						<div>
							<dt>{t("image")}</dt>
							<dd>{r.image}</dd>
						</div>
						{imageTag(r.image) && (
							<div>
								<dt>{t("tag")}</dt>
								<dd>{imageTag(r.image)}</dd>
							</div>
						)}
					</dl>
				</details>
				{missing.length > 0 && (
					<p>
						{missing.join(zh ? "、" : ", ")}
						{zh ? "未上报" : " unavailable"}
					</p>
				)}
			</section>
			<Ports row={r} />
		</>
	);
}

function Inventory({ rows, now }: { rows: Row[]; now?: number }) {
	const { zh, t } = useLabels();
	const [filter, setFilter] = useState("all");
	const [selected, setSelected] = useState("");
	const [columns, setColumns] = useState(1);
	const root = useRef<HTMLDivElement>(null);
	const panelId = useId();
	useLayoutEffect(() => {
		const el = root.current;
		if (!el) return;
		const measure = () =>
			setColumns(el.clientWidth >= 754 ? 3 : el.clientWidth >= 540 ? 2 : 1);
		const observer = new ResizeObserver(measure);
		measure();
		observer.observe(el);
		return () => observer.disconnect();
	}, []);
	const duration = (row: Row) => {
		const s = now ? elapsed(row, now) : null;
		if (s === null) return null;
		const d = Math.floor(s / 86400),
			h = Math.floor((s % 86400) / 3600),
			m = Math.floor((s % 3600) / 60);
		const parts = [
			d && (zh ? `${d} 天` : `${d}d`),
			h && (zh ? `${h} 小时` : `${h}h`),
			!d && m && (zh ? `${m} 分钟` : `${m}m`),
			s < 60 && (zh ? `${s} 秒` : `${s}s`),
		];
		return `${t("duration")} ${parts.filter(Boolean).join(" ")}`;
	};

	const groups: Record<string, Row[]> = {
		all: rows,
		running: rows.filter((r) => r.state === "running"),
		exited: rows.filter((r) => r.state === "exited"),
		issues: rows.filter(issue),
	};
	const visible = groups[filter];
	const compact =
		columns === 1 || !visible.some((r) => now && elapsed(r, now) !== null);
	const lines: Row[][] = [];
	for (let i = 0; i < visible.length; ) {
		const size = columns === 3 && visible.length - i === 4 ? 2 : columns;
		lines.push(visible.slice(i, i + size));
		i += size;
	}
	return (
		<div
			ref={root}
			className={`group ${s.list}`}
			data-columns={columns}
			data-compact={compact}
		>
			<div className="mb-3.5 flex flex-wrap items-center justify-center gap-0.5 md:mb-[18px] md:gap-1">
				{Object.entries(groups).map(([key, group]) => (
					<button
						type="button"
						key={key}
						className={s.filter}
						data-tone={key === "issues" && group.length ? "red" : ""}
						aria-pressed={filter === key}
						onClick={() => {
							setFilter(key);
							setSelected("");
						}}
					>
						{t(key)} <span className="text-xs">{group.length}</span>
					</button>
				))}
			</div>
			{visible.length === 0 && (
				<p className="py-8 text-center text-sm text-muted-foreground">
					{t("noMatch")}
				</p>
			)}
			{lines.map((line) => {
				const active = line.find((r) => r.id === selected);
				return (
					<div key={line[0].id} className={s.line} data-length={line.length}>
						{line.map((r) => {
							const expanded = active === r;
							const status = cardStatus(r);
							const uptime = duration(r);
							const runtime = uptime && (
								<span className="inline-flex flex-none items-center gap-[5px] whitespace-nowrap">
									<Clock3 size={13} aria-hidden />
									{uptime}
								</span>
							);
							return (
								<button
									type="button"
									key={r.id}
									className={`group/item ${s.item}`}
									aria-expanded={expanded}
									aria-controls={expanded ? panelId : undefined}
									onClick={() => setSelected(expanded ? "" : r.id)}
								>
									<span
										className="truncate text-[15px] leading-[21px] font-semibold"
										title={r.name}
									>
										{r.name}
									</span>
									<span
										className="flex shrink-0 items-center gap-1.5 text-(color:--ink)"
										data-tone={
											issue(r)
												? "red"
												: status === "running"
													? "green"
													: status === "starting"
														? "amber"
														: "grey"
										}
									>
										<i />
										{t(status)}
									</span>
									<span className="col-span-full flex min-w-0 items-center justify-between gap-2 text-muted-foreground leading-[18px] group-data-[compact=true]:row-start-2 group-data-[compact=true]:pr-[23px]">
										<span className="truncate" title={r.image}>
											{r.image}
										</span>
										{compact && runtime}
									</span>
									{compact ? (
										<ChevronDown
											className="col-start-2 row-start-2 justify-self-end text-muted-foreground group-aria-expanded/item:rotate-180"
											size={16}
											aria-hidden
										/>
									) : (
										<span className="col-span-full mt-[7px] flex items-center gap-1.5 border-t border-border/70 pt-2.5 leading-[18px] text-muted-foreground">
											{runtime ?? (
												<>
													<Network size={13} aria-hidden />
													<span className="truncate">
														{r.network_mode || t("missing")}
													</span>
												</>
											)}
											<ChevronDown
												className="ml-auto shrink-0 group-aria-expanded/item:rotate-180"
												size={16}
												aria-hidden
											/>
										</span>
									)}
								</button>
							);
						})}
						{active && (
							<Card
								id={panelId}
								key={`${active.id}-panel`}
								className={s.panel}
								role="region"
								aria-label={active.name}
							>
								<Panel row={active} now={now} compact={compact} />
							</Card>
						)}
					</div>
				);
			})}
		</div>
	);
}

export default function Containers(scope: Scope) {
	const { t } = useLabels();
	const { view, retry } = useSnapshot(scope);
	const ready = view?.status === "ready";
	if (ready && view.summary) return <Overview counts={view.summary} />;
	const rows = [...(view?.containers ?? [])].sort(
		(a, b) =>
			Number(issue(b)) - Number(issue(a)) || a.name.localeCompare(b.name),
	);
	return (
		<section aria-label={t("name")}>
			{ready && rows.length ? (
				<Inventory rows={rows} now={view.server_time} />
			) : (
				<div
					role="status"
					className="py-10 text-center text-sm text-muted-foreground"
				>
					{t(ready ? "empty" : (view?.status ?? "loading"))}
					{view?.status === "failed" && (
						<button type="button" onClick={retry} className="ml-3 underline">
							{t("retry")}
						</button>
					)}
				</div>
			)}
		</section>
	);
}
