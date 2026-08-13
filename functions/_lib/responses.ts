import { corsHeaders } from "./cors";

export function jsonWithCors(
  body: unknown,
  status: number,
  origin: string | null,
  methods: string,
): Response {
  return Response.json(body, {
    status,
    headers: corsHeaders(origin, methods),
  });
}

export function noContentWithCors(origin: string | null, methods: string): Response {
  return new Response(null, { status: 204, headers: corsHeaders(origin, methods) });
}
