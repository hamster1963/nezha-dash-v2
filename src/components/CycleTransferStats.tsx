import type React from "react";
import { useEffect, useState } from "react";
import type { CycleTransferStats, NezhaServer } from "@/types/nezha-api";

import { CycleTransferStatsClient } from "./CycleTransferStatsClient";

interface CycleTransferStatsProps {
	serverList: NezhaServer[];
	cycleStats: CycleTransferStats;
	className?: string;
}

export const CycleTransferStatsCard: React.FC<CycleTransferStatsProps> = ({
	serverList,
	cycleStats,
	className,
}) => {
	const [now, setNow] = useState(Date.now);
	const active = serverList.length > 0 && Object.keys(cycleStats).length > 0;
	useEffect(() => {
		if (!active) return;
		const refresh = () => setNow(Date.now());
		refresh();
		const timer = window.setInterval(refresh, 60_000);
		return () => window.clearInterval(timer);
	}, [active]);
	if (!active) {
		return null;
	}

	const serverIdList = serverList.map((server) => server.id.toString());

	return (
		<section className="grid grid-cols-1 md:grid-cols-3 gap-3">
			{Object.entries(cycleStats).map(([cycleId, cycleData]) => {
				if (!cycleData.server_name) {
					return null;
				}

				return Object.entries(cycleData.server_name).map(
					([serverId, serverName]) => {
						const transfer = cycleData.transfer?.[serverId] || 0;
						const nextUpdate = cycleData.next_update?.[serverId];

						if (!serverIdList.includes(serverId)) {
							return null;
						}

						if (!transfer && !nextUpdate) {
							return null;
						}

						// Support per-server max values (map) or single max value (number)
						const max =
							typeof cycleData.max === "object" && cycleData.max !== null
								? cycleData.max[serverId]
								: cycleData.max;

						// Support per-server from values (map) or single from value (string)
						const from =
							typeof cycleData.from === "object" && cycleData.from !== null
								? cycleData.from[serverId]
								: cycleData.from;

						// Support per-server to values (map) or single to value (string)
						const to =
							typeof cycleData.to === "object" && cycleData.to !== null
								? cycleData.to[serverId]
								: cycleData.to;

						// Skip rendering when required fields are missing or would cause invalid display
						if (!max || !from || !to) {
							return null;
						}

						return (
							<CycleTransferStatsClient
								key={`${cycleId}-${serverId}`}
								name={cycleData.name}
								now={now}
								from={from}
								to={to}
								max={max}
								serverStats={[
									{
										serverId,
										serverName,
										transfer,
										nextUpdate: nextUpdate || "",
									},
								]}
								className={className}
							/>
						);
					},
				);
			})}
		</section>
	);
};

export default CycleTransferStatsCard;
