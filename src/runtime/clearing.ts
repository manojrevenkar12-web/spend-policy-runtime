/** Consumes clearing and reversal events from Kafka and settles budget reservations. Redelivery is harmless. */
import { type Consumer, type Kafka } from "kafkajs";
import { z } from "zod";
import { type Store } from "./types";

export const CLEARING_TOPIC = "card.clearing";
const Event = z.union([
  z.object({ eventId: z.string(), authId: z.string(), kind: z.literal("clear"), cents: z.number().int().nonnegative() }),
  z.object({ eventId: z.string(), authId: z.string(), kind: z.literal("reverse") }),
]);

export type Outcome = "applied" | "duplicate" | "unknown_auth" | "invalid";

/** One message: parse, settle, report. Pure enough to test without a broker. */
export async function handleClearing(store: Store, raw: string): Promise<Outcome> {
  let parsed;
  try { parsed = Event.safeParse(JSON.parse(raw)); } catch { return "invalid"; }
  if (!parsed.success) return "invalid";
  return store.settle("budget-settlement", parsed.data);
}

export async function runClearingConsumer(kafka: Kafka, store: Store, groupId = "budget-settlement", onResult?: (o: Outcome) => void): Promise<Consumer> {
  const consumer = kafka.consumer({ groupId });
  await consumer.connect();
  await consumer.subscribe({ topic: CLEARING_TOPIC, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => {
      // An unknown authorisation is thrown so the offset is not committed and the event is retried after the decision lands.
      const o = await handleClearing(store, message.value?.toString() ?? "");
      onResult?.(o);
      if (o === "unknown_auth") throw new Error("clearing arrived before its authorisation; retrying");
    },
  });
  return consumer;
}
