import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  ConversationDetail,
  ConversationMessage,
  ConversationRole,
  ConversationSummary,
  ToolTraceEntry,
} from '@twiggy-genie/shared';

export interface ConversationRecord extends ConversationSummary {
  pendingConfirmationIdHash: string | null;
}

export interface ConversationRepository {
  create(userId: string, title: string): Promise<ConversationRecord>;
  listByUserId(userId: string): Promise<ConversationSummary[]>;
  findByIdForUser(userId: string, conversationId: string): Promise<ConversationRecord | null>;
  findDetailByIdForUser(userId: string, conversationId: string): Promise<ConversationDetail | null>;
  deleteForUser(userId: string, conversationId: string): Promise<boolean>;
  appendMessage(input: {
    conversationId: string;
    role: ConversationRole;
    content: string;
    toolTraces?: ToolTraceEntry[] | null;
  }): Promise<ConversationMessage>;
  updateState(options: {
    conversationId: string;
    userId: string;
    pendingConfirmationIdHash?: string | null;
    explicitBudgetInr?: number | null;
    title?: string;
  }): Promise<void>;
}

function toNullableNumber(value: { toNumber(): number } | number | null): number | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'number' ? value : value.toNumber();
}

function mapSummary(row: {
  id: string;
  userId: string;
  title: string;
  explicitBudgetInr: { toNumber(): number } | number | null;
  createdAt: Date;
  updatedAt: Date;
}): ConversationSummary {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    explicitBudgetInr: toNullableNumber(row.explicitBudgetInr),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapMessage(row: {
  id: string;
  conversationId: string;
  role: ConversationRole;
  content: string;
  toolTraces: Prisma.JsonValue | null;
  createdAt: Date;
}): ConversationMessage {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role,
    content: row.content,
    toolTraces: Array.isArray(row.toolTraces)
      ? (row.toolTraces as unknown as ToolTraceEntry[])
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createPrismaConversationRepository(prisma: PrismaClient): ConversationRepository {
  return {
    async create(userId: string, title: string): Promise<ConversationRecord> {
      const row = await prisma.conversation.create({
        data: { userId, title },
      });
      return {
        ...mapSummary(row),
        pendingConfirmationIdHash: row.pendingConfirmationIdHash,
      };
    },

    async listByUserId(userId: string): Promise<ConversationSummary[]> {
      const rows = await prisma.conversation.findMany({
        where: { userId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      });
      return rows.map(mapSummary);
    },

    async findByIdForUser(
      userId: string,
      conversationId: string,
    ): Promise<ConversationRecord | null> {
      const row = await prisma.conversation.findFirst({
        where: { id: conversationId, userId },
      });
      if (!row) return null;
      return {
        ...mapSummary(row),
        pendingConfirmationIdHash: row.pendingConfirmationIdHash,
      };
    },

    async findDetailByIdForUser(
      userId: string,
      conversationId: string,
    ): Promise<ConversationDetail | null> {
      const row = await prisma.conversation.findFirst({
        where: { id: conversationId, userId },
        include: {
          messages: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          },
        },
      });
      if (!row) return null;
      return {
        ...mapSummary(row),
        messages: row.messages.map(mapMessage),
      };
    },

    async deleteForUser(userId: string, conversationId: string): Promise<boolean> {
      const deleted = await prisma.conversation.deleteMany({
        where: { id: conversationId, userId },
      });
      return deleted.count > 0;
    },

    async appendMessage(input): Promise<ConversationMessage> {
      const [message] = await prisma.$transaction([
        prisma.conversationMessage.create({
          data: {
            conversationId: input.conversationId,
            role: input.role,
            content: input.content,
            ...(input.toolTraces
              ? { toolTraces: input.toolTraces as unknown as Prisma.InputJsonValue }
              : {}),
          },
        }),
        prisma.conversation.update({
          where: { id: input.conversationId },
          data: { updatedAt: new Date() },
        }),
      ]);
      return mapMessage(message);
    },

    async updateState(options): Promise<void> {
      const data: Prisma.ConversationUpdateManyMutationInput = {};
      if (options.pendingConfirmationIdHash !== undefined) {
        data.pendingConfirmationIdHash = options.pendingConfirmationIdHash;
      }
      if (options.explicitBudgetInr !== undefined) {
        data.explicitBudgetInr = options.explicitBudgetInr;
      }
      if (options.title !== undefined) {
        data.title = options.title;
      }
      if (Object.keys(data).length === 0) {
        return;
      }
      await prisma.conversation.updateMany({
        where: { id: options.conversationId, userId: options.userId },
        data,
      });
    },
  };
}
