import { setTimeout as delay } from "node:timers/promises";
import {
  ApolloClient,
  InMemoryCache,
  HttpLink,
  split,
  NormalizedCacheObject,
} from "@apollo/client";
import { GraphQLWsLink } from "@apollo/client/link/subscriptions";
import { getMainDefinition } from "@apollo/client/utilities";
import { createClient } from "graphql-ws";
import WebSocket from "ws";
import type { TypedDocumentNode } from "@graphql-typed-document-node/core";

const MAX_RECONNECT_DELAY_MS = 5000;
const SERVER_POLL_INTERVAL_MS = 200;

export type GraphQLServiceOptions = {
  httpUrl: string;
  wsUrl: string;
};

export class GraphQLService {
  private readonly httpUrl: string;
  private readonly wsUrl: string;
  private apollo: ApolloClient<NormalizedCacheObject>;

  constructor(options: GraphQLServiceOptions) {
    this.httpUrl = options.httpUrl;
    this.wsUrl = options.wsUrl;
    this.apollo = this.createApolloClient();
  }

  public async healthCheck(): Promise<boolean> {
    // Minimal HEAD/GET ping against HTTP endpoint
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(this.httpUrl, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: "{ __typename }" }),
      });
      clearTimeout(id);
      return res.ok;
    } catch {
      return false;
    }
  }

  public async testReconnect(maxAttempts = 3): Promise<boolean> {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const ok = await this.healthCheck();
      if (ok) return true;
      await delay(500 * attempt);
    }
    return false;
  }

  /** Waits until the server responds. Returns false on timeout or abort. */
  public async waitUntilReady(
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (!signal?.aborted && Date.now() < deadline) {
      if (await this.healthCheck()) return true;
      await delay(SERVER_POLL_INTERVAL_MS);
    }
    return false;
  }

  private createApolloClient(): ApolloClient<NormalizedCacheObject> {
    const httpLink = new HttpLink({
      uri: this.httpUrl,
      fetch: globalThis.fetch,
    });

    const wsLink = new GraphQLWsLink(
      createClient({
        url: this.wsUrl.startsWith("ws")
          ? this.wsUrl
          : this.wsUrl.replace(/^http/, "ws"),
        webSocketImpl: WebSocket,
        // The server can be restarted at any time while the app is running, and
        // a subscription that gives up is never created again.
        retryAttempts: Infinity,
        shouldRetry: () => true,
        retryWait: (retries) =>
          delay(Math.min(500 * 2 ** retries, MAX_RECONNECT_DELAY_MS)),
      }),
    );

    const link = split(
      ({ query }) => {
        const def = getMainDefinition(query);
        return (
          def.kind === "OperationDefinition" && def.operation === "subscription"
        );
      },
      wsLink,
      httpLink,
    );

    return new ApolloClient({
      link,
      cache: new InMemoryCache(),
      connectToDevTools: false,
      defaultOptions: {
        // To avoid unexpected caching, we always fetch the latest data
        query: { fetchPolicy: "no-cache" },
        watchQuery: { fetchPolicy: "no-cache" },
      },
    });
  }

  public async query<
    TData,
    TVariables extends Record<string, unknown> = Record<string, unknown>,
  >(
    document: TypedDocumentNode<TData, TVariables>,
    variables?: TVariables,
  ): Promise<TData> {
    const res = await this.apollo.query({ query: document, variables });
    return res.data;
  }

  public async mutate<
    TData,
    TVariables extends Record<string, unknown> = Record<string, unknown>,
  >(
    document: TypedDocumentNode<TData, TVariables>,
    variables?: TVariables,
  ): Promise<TData> {
    const res = await this.apollo.mutate({ mutation: document, variables });
    if (!res.data) throw new Error("Empty mutation response");
    return res.data;
  }

  public subscribe<
    TData,
    TVariables extends Record<string, unknown> = Record<string, unknown>,
  >(
    document: TypedDocumentNode<TData, TVariables>,
    variables: TVariables,
    next: (data: TData) => void,
    error?: (err: unknown) => void,
  ): () => void {
    const sub = this.apollo
      .subscribe({ query: document, variables })
      .subscribe({
        next: (payload) => next(payload.data as TData),
        error: (err) => error?.(err),
      });
    return () => sub.unsubscribe();
  }
}
