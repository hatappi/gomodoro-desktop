import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parse } from "graphql";
import type { TypedDocumentNode } from "@graphql-typed-document-node/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";
import { GraphQLService } from "./GraphQLService";

type EventData = { eventReceived: string };

const EVENT_SUBSCRIPTION = parse(
  "subscription { eventReceived }",
) as TypedDocumentNode<EventData, Record<string, never>>;

const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Starts a server that answers health checks and sends one event to each subscriber. */
async function startServer(event: string, port = 0) {
  const http: Server = createServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: { __typename: "Query" } }));
  });
  const ws = new WebSocketServer({
    server: http,
    handleProtocols: () => "graphql-transport-ws",
  });
  ws.on("connection", (socket) => {
    socket.on("message", (raw) => {
      const message = JSON.parse(raw.toString());
      if (message.type === "connection_init") {
        socket.send(JSON.stringify({ type: "connection_ack" }));
      }
      if (message.type === "subscribe") {
        const payload = { data: { eventReceived: event } };
        socket.send(JSON.stringify({ type: "next", id: message.id, payload }));
      }
    });
  });
  await new Promise<void>((resolve) =>
    http.listen(port, "127.0.0.1", () => resolve()),
  );

  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    ws.clients.forEach((client) => client.terminate());
    ws.close();
    http.closeAllConnections();
    await new Promise((resolve) => http.close(resolve));
  };
  cleanups.push(stop);
  return { port: (http.address() as AddressInfo).port, stop };
}

function createService(port: number) {
  return new GraphQLService({
    httpUrl: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}`,
  });
}

describe("GraphQLService", () => {
  it("keeps receiving events after the server is down for a while", async () => {
    const first = await startServer("before restart");
    const events: string[] = [];
    const onError = vi.fn();
    const unsubscribe = createService(first.port).subscribe(
      EVENT_SUBSCRIPTION,
      {},
      (data) => events.push(data.eventReceived),
      onError,
    );
    cleanups.push(unsubscribe);
    await vi.waitFor(() => expect(events).toEqual(["before restart"]));

    await first.stop();
    // Long enough to use up a small, fixed number of retries.
    await new Promise((resolve) => setTimeout(resolve, 9000));
    await startServer("after restart", first.port);

    await vi.waitFor(
      () => expect(events).toEqual(["before restart", "after restart"]),
      { timeout: 6000 },
    );
    expect(onError).not.toHaveBeenCalled();
  }, 20_000);

  it("waits for a server that is still starting", async () => {
    const reserved = await startServer("unused");
    await reserved.stop();
    const ready = createService(reserved.port).waitUntilReady(5000);

    await new Promise((resolve) => setTimeout(resolve, 500));
    await startServer("unused", reserved.port);

    await expect(ready).resolves.toBe(true);
  });

  it("stops waiting when it is aborted", async () => {
    const reserved = await startServer("unused");
    await reserved.stop();

    await expect(
      createService(reserved.port).waitUntilReady(60_000, AbortSignal.abort()),
    ).resolves.toBe(false);
  });
});
