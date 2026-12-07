import {
  MongoClient,
  type ClientSession,
  type Document,
  type Filter,
  type FindOptions,
  type UpdateFilter,
} from 'mongodb';
import { randomUUID } from 'node:crypto';
import { schemas, references, type CollectionName } from './schema';

export type Row = Record<string, unknown> & { id: string };
type Stored = Row & { _id: string };
export type Store = ReturnType<typeof store>;
let connection: Promise<MongoClient> | undefined;
export async function mongoClient() {
  if (!connection) {
    const uri = process.env.MONGODB_URI;
    if (!uri)
      throw new Error(
        'Set MONGODB_URI to your MongoDB Atlas connection string before starting SchoolLedger.',
      );
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      minPoolSize: 0,
      maxIdleTimeMS: 30_000,
      serverSelectionTimeoutMS: 10_000,
      connectTimeoutMS: 10_000,
    });
    connection = client.connect().catch(async (error) => {
      connection = undefined;
      await client.close();
      throw error;
    });
  }
  return connection;
}
export async function nativeDatabase() {
  return (await mongoClient()).db(process.env.MONGODB_DATABASE || 'schoolledger');
}
function clean(doc: Document | null): Row | undefined {
  if (!doc) return undefined;
  const { _id, ...row } = doc;
  return row as Row;
}
function store(session?: ClientSession) {
  async function collection(name: CollectionName) {
    return (await nativeDatabase()).collection<Stored>(name);
  }
  async function checkReferences(name: CollectionName, data: Record<string, unknown>) {
    for (const [field, target] of Object.entries(references[name] || {})) {
      if (data[field] != null && !(await api.findOne(target, { id: String(data[field]) })))
        throw new Error(
          `The selected ${field.replace(/_id$/, '').replaceAll('_', ' ')} does not exist.`,
        );
    }
  }
  const api = {
    async find(
      name: CollectionName,
      filter: Filter<Stored> = {},
      options: FindOptions<Stored> = {},
    ): Promise<Row[]> {
      const rows = await (
        await collection(name)
      )
        .find(filter, { ...options, session, projection: { ...options.projection, _id: 0 } })
        .toArray();
      return rows as Row[];
    },
    async findOne(
      name: CollectionName,
      filter: Filter<Stored> = {},
      options: FindOptions<Stored> = {},
    ): Promise<Row | undefined> {
      return clean(
        await (
          await collection(name)
        ).findOne(filter, { ...options, session, projection: { ...options.projection, _id: 0 } }),
      );
    },
    async insert(name: CollectionName, input: Record<string, unknown>): Promise<Row> {
      const data = schemas[name].parse({
        id: randomUUID(),
        created_at: new Date().toISOString(),
        ...input,
      }) as Row;
      await checkReferences(name, data);
      await (await collection(name)).insertOne({ ...data, _id: data.id }, { session });
      return data;
    },
    async update(
      name: CollectionName,
      filter: Filter<Stored>,
      update: UpdateFilter<Document>,
    ): Promise<Row | undefined> {
      if (update.$set) {
        const previous = await api.findOne(name, filter);
        if (!previous) return undefined;
        schemas[name].parse({ ...previous, ...update.$set });
        await checkReferences(name, update.$set);
      }
      return clean(
        await (
          await collection(name)
        ).findOneAndUpdate(filter, update as UpdateFilter<Stored>, {
          session,
          returnDocument: 'after',
        }),
      );
    },
    async upsert(
      name: CollectionName,
      filter: Filter<Stored>,
      input: Record<string, unknown>,
    ): Promise<void> {
      const data = schemas[name].parse({
        id: randomUUID(),
        created_at: new Date().toISOString(),
        ...input,
      }) as Row;
      await checkReferences(name, data);
      await (
        await collection(name)
      ).updateOne(filter, { $setOnInsert: { ...data, _id: data.id } }, { session, upsert: true });
    },
    async remove(name: CollectionName, filter: Filter<Stored>) {
      return (await collection(name)).deleteMany(filter, { session });
    },
    async count(name: CollectionName, filter: Filter<Stored> = {}) {
      return (await collection(name)).countDocuments(filter, { session });
    },
    async aggregate(name: CollectionName, pipeline: Document[]): Promise<Row[]> {
      return (await collection(name))
        .aggregate<Row>([...pipeline, { $unset: '_id' }], { session })
        .toArray();
    },
  };
  return api;
}
const database = {
  ...store(),
  async transaction<T>(fn: (tx: Store) => Promise<T>): Promise<T> {
    const client = await mongoClient();
    return client.withSession((session) =>
      session.withTransaction(() => fn(store(session)), {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
      }),
    );
  },
  async close() {
    const pending = connection;
    connection = undefined;
    if (pending) await (await pending).close();
  },
};
export const db = () => database;
export const number = (value: unknown) => Number(value ?? 0);
