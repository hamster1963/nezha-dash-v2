// Only the user tab projection is accepted.
const fields: Record<string, string> = {
	s: "summary",
	t: "server_time",
	v: "version",
	u: "unchanged",
	q: "status",
	a: "updated_at",
	c: "containers",
};
const container: Record<string, string> = {
	i: "id",
	n: "name",
	g: "image",
	s: "state",
	h: "health",
	t: "started",
	c: "created",
	m: "network_mode",
	p: "ports",
};
const port = { a: "IP", u: "PublicPort", d: "PrivatePort", y: "Type" };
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

function expand(
	raw: unknown,
	keys: Record<string, string>,
): Record<string, unknown> {
	if (!raw || typeof raw !== "object" || Array.isArray(raw))
		throw new Error("Invalid inventory");
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(raw)) {
		if (!Object.prototype.propertyIsEnumerable.call(keys, k))
			throw new Error("Invalid inventory key");
		out[keys[k]] = v;
	}
	return out;
}
// This tab only consumes single-server responses, never a fleet or a cursor for another user.
export function inventory<T>(raw: T, anonymous = false): T {
	const obj = expand(raw, fields);
	if (typeof obj.status !== "string")
		throw new Error("Invalid inventory status");
	if (obj.summary !== undefined)
		return { status: obj.status, summary: counts(obj.summary) } as T;
	if (
		anonymous &&
		Object.keys(obj).some(
			(k) =>
				k !== "status" &&
				obj[k] != null &&
				!(k === "updated_at" && obj[k] === 0),
		)
	)
		throw new Error("Invalid public response");
	if (Array.isArray(obj.containers))
		obj.containers = obj.containers.map((x) => {
			const row = expand(x, container);
			if (Array.isArray(row.ports))
				row.ports = row.ports.map((p) => expand(p, port));
			return row;
		});
	return obj as T;
}
