import { failure, success } from '../shared/result.js';
import type {
  KnowledgeChunk,
  KnowledgeDocument,
  KnowledgeManager,
  KnowledgePipeline,
  KnowledgeProvider,
  KnowledgeQuery,
  KnowledgeRegistry,
  KnowledgeResult,
  KnowledgeStore,
} from './types.js';

export const createKnowledgeRegistry = (): KnowledgeRegistry => {
  const providers = new Map<string, KnowledgeProvider>();

  return {
    register: (name, provider) => {
      providers.set(name, provider);
    },
    get: (name) => providers.get(name),
  };
};

export interface KnowledgePipelineRunner {
  run(document: KnowledgeDocument): Promise<readonly KnowledgeChunk[]>;
}

const createInMemoryKnowledgeStore = (): KnowledgeStore => {
  const documents = new Map<string, KnowledgeDocument>();
  const keyFor = (id: string, organizationId?: string): string =>
    `${organizationId ?? 'global'}:${id}`;

  return {
    register: async () => undefined,
    import: async (_collection, importedDocuments) => {
      for (const document of importedDocuments) {
        documents.set(keyFor(document.metadata.id, document.metadata.organizationId), document);
      }
    },
    retrieve: async (id, organizationId) => {
      const organizationDocument = organizationId
        ? documents.get(keyFor(id, organizationId))
        : undefined;
      const globalDocument = documents.get(keyFor(id));
      const document = organizationDocument ??
        (globalDocument?.metadata.visibility === 'public'
          ? globalDocument
          : organizationId
            ? undefined
            : globalDocument ?? [...documents.values()].find((entry) => entry.metadata.id === id));
      if (!document) return undefined;
      if (!organizationId || document.metadata.organizationId === organizationId || document.metadata.visibility === 'public') {
        return document;
      }
      return undefined;
    },
    update: async (document) => {
      documents.set(keyFor(document.metadata.id, document.metadata.organizationId), document);
    },
    delete: async (id) => {
      for (const [key, document] of documents) {
        if (document.metadata.id === id) documents.delete(key);
      }
    },
    version: async (documentId) => {
      return [...documents.values()].filter((document) => document.metadata.id === documentId);
    },
  };
};

const queryTerms = (text: string): readonly string[] =>
  [...new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? [])];

const scoreDocument = (document: KnowledgeDocument, terms: readonly string[]): number => {
  const searchableText = [
    document.title,
    document.content,
    ...document.metadata.tags,
    document.metadata.source ?? '',
  ].join(' ').toLowerCase();

  return terms.reduce((score, term) => score + (searchableText.includes(term) ? 1 : 0), 0);
};

const createChunks = (document: KnowledgeDocument): readonly KnowledgeChunk[] => {
  const text = `${document.title}\n${document.content}`.trim();
  const chunkSize = 1_000;
  const chunks: KnowledgeChunk[] = [];
  for (let offset = 0, index = 0; offset < text.length; offset += chunkSize, index += 1) {
    chunks.push({
      id: `${document.metadata.id}:${index}`,
      documentId: document.metadata.id,
      index,
      content: text.slice(offset, offset + chunkSize),
      metadata: document.metadata,
    });
  }
  return chunks;
};

export const createKnowledgePipeline = (): KnowledgePipeline => ({
  stages: ['import', 'validate', 'normalize', 'chunk', 'index', 'store', 'retrieve', 'version', 'archive'],
});

export const createKnowledgeManager = (
  registry: KnowledgeRegistry = createKnowledgeRegistry(),
  pipeline: KnowledgePipelineRunner = {
    run: async (document) => createChunks(document),
  },
  store: KnowledgeStore = createInMemoryKnowledgeStore(),
): KnowledgeManager => {
  const documents = new Map<string, Readonly<{ collection: string; document: KnowledgeDocument }>>();
  const keyFor = (document: KnowledgeDocument): string =>
    `${document.metadata.organizationId ?? 'global'}:${document.metadata.id}`;
  const search = async (query: KnowledgeQuery): Promise<KnowledgeResult<readonly KnowledgeDocument[]>> => {
    try {
      const terms = queryTerms(query.text);
      if (terms.length === 0) {
        return success([]);
      }

      const offset = Math.max(query.offset ?? 0, 0);
      const limit = Math.min(Math.max(query.limit ?? documents.size, 0), 100);
      const matches = [...documents.values()]
        .filter(({ collection, document }) => {
          if (query.collection && collection !== query.collection) return false;
          if (!query.organizationId) return true;
          return document.metadata.organizationId === query.organizationId ||
            document.metadata.visibility === 'public';
        })
        .map(({ document }) => ({ document, score: scoreDocument(document, terms) }))
        .filter(({ score }) => score > 0)
        .sort((left, right) => right.score - left.score || left.document.metadata.id.localeCompare(right.document.metadata.id))
        .slice(offset, offset + limit)
        .map(({ document }) => document);

      return success(matches);
    } catch (error) {
      return failure(error instanceof Error ? error : new Error(String(error)));
    }
  };

  return {
    register: (name, provider) => {
      registry.register(name, provider);
    },
    import: async (sourceName) => {
      const provider = registry.get(sourceName);
      if (!provider) {
        throw new Error(`Knowledge provider not registered: ${sourceName}`);
      }

      const importedDocuments = await provider.import({ name: sourceName, import: async () => [] });
      for (const document of importedDocuments) {
        if (!document.metadata.id || !document.title.trim() || !document.content.trim()) {
          throw new Error(`Invalid knowledge document from source: ${sourceName}`);
        }
        await pipeline.run(document);
      }
      await store.import({ name: sourceName, version: '1', documents: importedDocuments }, importedDocuments);
      for (const document of importedDocuments) {
        documents.set(keyFor(document), { collection: sourceName, document });
      }
      return importedDocuments;
    },
    index: async (document) => {
      if (!document.metadata.id || !document.title.trim() || !document.content.trim()) {
        throw new Error('Knowledge document requires an id, title, and content');
      }
      const chunks = await pipeline.run(document);
      await store.update(document);
      documents.set(keyFor(document), {
        collection: document.metadata.source ?? 'default',
        document,
      });
      return chunks;
    },
    search,
    retrieve: async (query: KnowledgeQuery): Promise<KnowledgeResult<readonly KnowledgeDocument[]>> => {
      const searchResult = await search(query);
      if (searchResult.isFailure) {
        return searchResult;
      }

      try {
        const retrieved = [] as KnowledgeDocument[];
        for (const document of searchResult.value) {
          const storedDocument = await store.retrieve(document.metadata.id, query.organizationId);
          if (!storedDocument) {
            return failure(new Error(`Knowledge document not found: ${document.metadata.id}`));
          }
          retrieved.push(storedDocument);
        }
        return success(retrieved);
      } catch (error) {
        return failure(error instanceof Error ? error : new Error(String(error)));
      }
    },
    update: async (document) => {
      await store.update(document);
      documents.set(keyFor(document), {
        collection: document.metadata.source ?? 'default',
        document,
      });
    },
    delete: async (id) => {
      await store.delete(id);
      for (const [key, entry] of documents) {
        if (entry.document.metadata.id === id) documents.delete(key);
      }
    },
    version: async (documentId) => store.version(documentId),
  };
};
