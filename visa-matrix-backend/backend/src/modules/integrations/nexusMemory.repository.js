import supabase from "../../config/supabase.js";

const tableName = "nexus_memories";

const assertNoError = (error, message) => {
  if (error) throw new Error(message);
};

export const createNexusMemoryRepository = (database = supabase) => ({
  list: async (owner, now) => {
    const ownerQuery = () =>
      database
        .from(tableName)
        .delete()
        .eq("user_id", owner.userId)
        .eq("organization_id", owner.organizationId);

    const { error: retentionError } = await ownerQuery().lte("expires_at", now);
    assertNoError(retentionError, "NEXUS memory retention cleanup failed.");

    const { data, error } = await database
      .from(tableName)
      .select("record_key, content, tags, created_at")
      .eq("user_id", owner.userId)
      .eq("organization_id", owner.organizationId)
      .gt("expires_at", now)
      .order("created_at", { ascending: false })
      .limit(20);
    assertNoError(error, "NEXUS memory retrieval failed.");
    return data ?? [];
  },
  store: async (owner, record, expiresAt) => {
    const { error } = await database.from(tableName).insert({
      organization_id: owner.organizationId,
      user_id: owner.userId,
      record_key: record.recordKey,
      content: record.content,
      tags: record.tags,
      expires_at: expiresAt,
    });
    assertNoError(error, "NEXUS memory write failed.");
  },
  delete: async (owner, recordKey) => {
    const { error } = await database
      .from(tableName)
      .delete()
      .eq("user_id", owner.userId)
      .eq("organization_id", owner.organizationId)
      .eq("record_key", recordKey);
    assertNoError(error, "NEXUS memory deletion failed.");
  },
});

export const nexusMemoryRepository = createNexusMemoryRepository();
