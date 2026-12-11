/**
 * The relay publishes outbox rows to Kafka and only then marks them published. A crash in between republishes the
 * same event id, so consumers deduplicate by event id: at-least-once delivery, exactly-once effect.
 */
import { type Kafka, type Producer } from "kafkajs";
import { type Store } from "./types";

export interface Publisher { send(topic: string, messages: { key: string; value: string; headers: Record<string, string> }[]): Promise<void> }

export async function relayOnce(store: Store, pub: Publisher, batch = 100): Promise<number> {
  const rows = await store.unpublished(batch);
  const byTopic = new Map<string, typeof rows>();
  for (const r of rows) byTopic.set(r.topic, [...(byTopic.get(r.topic) ?? []), r]);
  for (const [topic, rs] of byTopic)
    await pub.send(topic, rs.map((r) => ({ key: r.key, value: JSON.stringify(r.payload), headers: { "event-id": r.eventId } })));
  await store.markPublished(rows.map((r) => r.id));
  return rows.length;
}

export class KafkaPublisher implements Publisher {
  private producer: Producer;
  constructor(kafka: Kafka) { this.producer = kafka.producer({ idempotent: true, maxInFlightRequests: 1 }); }
  connect() { return this.producer.connect(); }
  disconnect() { return this.producer.disconnect(); }
  async send(topic: string, messages: { key: string; value: string; headers: Record<string, string> }[]) {
    await this.producer.send({ topic, acks: -1, messages });
  }
}
