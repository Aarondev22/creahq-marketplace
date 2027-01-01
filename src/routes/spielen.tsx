import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/spielen")({
  beforeLoad: () => {
    throw redirect({ to: "/sprache", replace: true });
  },
  component: () => null,
});
