type ServerErrorInput = {
  request?: Request;
  route: string;
  error: unknown;
};

/**
 * Minimal server-side error logger for account endpoints.
 * Never logs request bodies, cookies, authorization headers, or credentials.
 */
export function logServerError({ request, route, error }: ServerErrorInput) {
  const detail =
    error instanceof Error
      ? { name: error.name, message: error.message }
      : { message: String(error) };

  console.error("[avenzo]", {
    route,
    path: request ? new URL(request.url).pathname : undefined,
    ...detail,
  });
}
