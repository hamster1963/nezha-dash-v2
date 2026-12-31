export function counts(value: unknown): number[] {
	if (
		!Array.isArray(value) ||
		value.length !== 4 ||
		!value.every((n) => Number.isInteger(n) && n >= 0 && n <= 512) ||
		value[1] + value[2] > value[0] ||
		value[3] > value[0]
	)
		throw new Error("Invalid counts");
	return value;
}

function check(
	raw: unknown,
	keys: string[],
): asserts raw is Record<string, unknown> {
	if (
		!raw ||
		typeof raw !== "object" ||
		Array.isArray(raw) ||
		Object.keys(raw).some((key) => !keys.includes(key))
	)
		throw new Error("Invalid inventory");
}

// Accept only the single-server tab projection, never a fleet or control data.
export function inventory<T>(raw: T, anonymous = false): T {
	check(raw, [
		"status",
		"summary",
		"version",
		"unchanged",
		"updated_at",
		"server_time",
		"containers",
	]);
	if (typeof raw.status !== "string")
		throw new Error("Invalid inventory status");
	if (raw.summary !== undefined)
		return { status: raw.status, summary: counts(raw.summary) } as T;
	if (
		anonymous &&
		Object.entries(raw).some(
			([k, v]) =>
				k !== "status" && v != null && !(k === "updated_at" && v === 0),
		)
	)
		throw new Error("Invalid public response");
	if (Array.isArray(raw.containers))
		for (const row of raw.containers) {
			check(row, [
				"id",
				"name",
				"image",
				"state",
				"health",
				"started",
				"created",
				"network_mode",
				"ports",
			]);
			if (Array.isArray(row.ports))
				for (const port of row.ports)
					check(port, ["IP", "PublicPort", "PrivatePort", "Type"]);
		}
	return raw;
}
