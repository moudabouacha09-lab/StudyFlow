import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter, type Href } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemVault } from "@/app/context/system-vault-context";
import {
  ConfirmSheet,
  StateView,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MAX_FONT_SCALE,
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { formatFileSize } from "@/lib/study-resources";
import {
  filterVaultFiles,
  getTrashDaysRemaining,
  isBackupReminderDue,
  UNASSIGNED_MODULE_ID,
  VAULT_CATEGORIES,
  type VaultCategory,
  type VaultFileEntry,
} from "@/lib/vault-model";

type VaultBrowserSectionProps = {
  onNotice: (message: string) => void;
};

function getCategoryIcon(category: VaultCategory): React.ComponentProps<typeof MaterialCommunityIcons>["name"] {
  switch (category) {
    case "Cours":
      return "book-open-variant";
    case "TD":
      return "pencil-ruler";
    case "TP":
      return "flask-outline";
    case "Exams":
      return "file-certificate-outline";
    case "Summaries":
      return "note-text-outline";
    case "Media":
      return "play-box-outline";
  }
}

export function VaultBrowserSection({ onNotice }: VaultBrowserSectionProps) {
  const router = useRouter();
  const { save, semester } = useSystemHunter();
  const { settings, triggerFeedback } = useSystemSettings();
  const {
    status,
    errorMessage,
    busyMessage,
    files,
    trashedFiles,
    stagedImports,
    lastImportSummary,
    clearLastImportSummary,
    refreshVault,
    pickAndStageFiles,
    pickAndStageFolder,
    updateStagedItem,
    confirmStagedImports,
    cancelPendingImports,
    rebuildIndex,
    updateFileMetadata,
    trashFile,
    restoreFromTrash,
    emptyTrash,
    openVaultFile,
    setStagedArchitectFile,
  } = useSystemVault();

  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<VaultCategory | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [editingFile, setEditingFile] = useState<VaultFileEntry | null>(null);
  const [editTagsText, setEditTagsText] = useState("");
  const [editModuleId, setEditModuleId] = useState("");
  const [editCategory, setEditCategory] = useState<VaultCategory>("Cours");

  const [architectConfirmFile, setArchitectConfirmFile] =
    useState<VaultFileEntry | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [emptyTrashConfirm, setEmptyTrashConfirm] = useState(false);

  const moduleChoices = useMemo(
    () => [
      ...semester.modules.map((m) => ({ id: m.id, name: m.name })),
      { id: UNASSIGNED_MODULE_ID, name: "General" },
    ],
    [semester.modules],
  );

  const filteredFiles = useMemo(
    () =>
      filterVaultFiles(files, {
        moduleId: selectedModuleId,
        category: selectedCategory,
        query: searchQuery,
      }),
    [files, searchQuery, selectedCategory, selectedModuleId],
  );

  const hasContent =
    files.length > 0 || (save ? save.ledger.length > 0 || save.player.totalXP > 0 : false);
  const backupDue = isBackupReminderDue(settings.lastBackupAt, Date.now(), hasContent);

  const getModuleLabel = (id: string) =>
    moduleChoices.find((m) => m.id === id)?.name ?? id;

  const handleOpenFile = async (file: VaultFileEntry) => {
    const res = await openVaultFile(file);
    if (!res.ok) {
      onNotice(res.error);
      return;
    }
    if (res.mode === "in_app_viewer") {
      router.push({
        pathname: "/resource-viewer" as never,
        params: {
          type: res.viewerKind,
          title: file.name,
          uri: res.uri,
        } as never,
      });
    }
  };

  const openMetadataEditor = (file: VaultFileEntry) => {
    setEditingFile(file);
    setEditTagsText(file.tags.join(", "));
    setEditModuleId(file.moduleId);
    setEditCategory(file.category);
  };

  const handleSaveMetadata = async () => {
    if (!editingFile) return;
    const tags = editTagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const res = await updateFileMetadata(editingFile.id, {
      tags,
      moduleId: editModuleId,
      category: editCategory,
    });
    if (!res.ok) {
      onNotice(res.error ?? "Could not update file.");
      return;
    }
    triggerFeedback("confirm");
    setEditingFile(null);
    onNotice("File metadata updated.");
  };

  if (status === "unsupported") {
    return (
      <StateView
        mode="empty"
        title="Native vault required"
        message="StudyFlowVault stores files locally with chunked SHA-256 deduplication on Android and iOS."
      />
    );
  }

  if (status === "loading") {
    return (
      <StateView
        mode="loading"
        title="Loading SPACE vault"
        message="Checking StudyFlowVault index and cleaning expired trash."
      />
    );
  }

  if (status === "error") {
    return (
      <StateView
        mode="error"
        title="Vault unavailable"
        message={errorMessage ?? "Could not access StudyFlowVault."}
        actionLabel="Retry"
        onAction={() => void refreshVault()}
      />
    );
  }

  return (
    <View style={styles.container}>
      {backupDue ? (
        <View style={styles.reminderBanner}>
          <MaterialCommunityIcons
            name="shield-alert-outline"
            size={18}
            color={SYSTEM_COLORS.gold}
          />
          <SystemText variant="caption" color={SYSTEM_COLORS.text1} style={styles.flexText}>
            Weekly backup reminder: uninstalling deletes StudyFlowVault files. Use the BACKUP tab to export a ZIP.
          </SystemText>
        </View>
      ) : null}

      {/* Actions */}
      <View style={styles.actionsGrid}>
        <SystemButton
          label="Import files"
          icon="file-plus-outline"
          variant="primary"
          disabled={Boolean(busyMessage)}
          onPress={() => {
            void pickAndStageFiles().then((res) => {
              if (!res.ok && res.error) onNotice(res.error);
            });
          }}
          style={styles.actionBtn}
        />
        <SystemButton
          label="Import folder"
          icon="folder-plus-outline"
          variant="secondary"
          disabled={Boolean(busyMessage)}
          onPress={() => {
            void pickAndStageFolder().then((res) => {
              if (!res.ok && res.error) onNotice(res.error);
            });
          }}
          style={styles.actionBtn}
        />
        <SystemButton
          label="Rebuild index"
          icon="database-refresh-outline"
          variant="secondary"
          disabled={Boolean(busyMessage)}
          onPress={() => {
            void rebuildIndex().then((res) => {
              if (res.ok) {
                triggerFeedback("confirm");
                onNotice(`Index rebuilt (${res.indexedCount ?? 0} file(s) hashed).`);
              } else if (res.error) {
                onNotice(res.error);
              }
            });
          }}
          style={styles.actionBtn}
        />
        <SystemButton
          label={`Trash (${trashedFiles.length})`}
          icon="trash-can-outline"
          variant="secondary"
          onPress={() => setTrashOpen(true)}
          style={styles.actionBtn}
        />
      </View>

      {busyMessage ? (
        <View style={styles.busyBox}>
          <SystemText variant="caption" color={SYSTEM_COLORS.cyan}>
            {busyMessage}
          </SystemText>
        </View>
      ) : null}

      {lastImportSummary &&
      (lastImportSummary.addedCount > 0 ||
        lastImportSummary.skippedDuplicates.length > 0 ||
        lastImportSummary.failed.length > 0) &&
      stagedImports.length === 0 ? (
        <View style={styles.summaryNotice}>
          <SystemText variant="caption" color={SYSTEM_COLORS.text1} style={styles.flexText}>
            {`Import result: ${lastImportSummary.addedCount} added · ${lastImportSummary.skippedDuplicates.length} duplicate(s) skipped${
              lastImportSummary.failed.length > 0
                ? ` · ${lastImportSummary.failed.length} failed`
                : ""
            }.`}
          </SystemText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss import summary"
            onPress={clearLastImportSummary}
            style={styles.iconBtn}
          >
            <MaterialCommunityIcons name="close" size={18} color={SYSTEM_COLORS.text2} />
          </Pressable>
        </View>
      ) : null}

      {/* Search */}
      <TextInput
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search vault names or tags..."
        placeholderTextColor={SYSTEM_COLORS.text3}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={styles.searchInput}
      />

      {/* Module filter chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelectedModuleId(null)}
          style={[styles.chip, selectedModuleId === null ? styles.chipActive : null]}
        >
          <SystemText
            variant="caption"
            role="display"
            weight="semibold"
            color={selectedModuleId === null ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
          >
            All modules
          </SystemText>
        </Pressable>
        {moduleChoices.map((mod) => {
          const active = selectedModuleId === mod.id;
          return (
            <Pressable
              key={mod.id}
              accessibilityRole="button"
              onPress={() => setSelectedModuleId(active ? null : mod.id)}
              style={[styles.chip, active ? styles.chipActive : null]}
            >
              <SystemText
                variant="caption"
                role="display"
                weight="semibold"
                color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
              >
                {mod.name}
              </SystemText>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Category filter chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelectedCategory(null)}
          style={[styles.chip, selectedCategory === null ? styles.chipActive : null]}
        >
          <SystemText
            variant="caption"
            role="display"
            weight="semibold"
            color={selectedCategory === null ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
          >
            All types
          </SystemText>
        </Pressable>
        {VAULT_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <Pressable
              key={cat}
              accessibilityRole="button"
              onPress={() => setSelectedCategory(active ? null : cat)}
              style={[styles.chip, active ? styles.chipActive : null]}
            >
              <SystemText
                variant="caption"
                role="display"
                weight="semibold"
                color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
              >
                {cat}
              </SystemText>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Virtualized File List */}
      <FlatList
        data={filteredFiles}
        keyExtractor={(item) => item.id}
        scrollEnabled={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={5}
        ListEmptyComponent={
          <StateView
            mode="empty"
            title={files.length === 0 ? "Vault is empty" : "No matching files"}
            message={
              files.length === 0
                ? "Import PDFs, notes, images, or media. Duplicates are skipped automatically by SHA-256."
                : "Adjust your module, category, or search filter."
            }
            actionLabel={files.length === 0 ? "Import files" : "Clear filters"}
            onAction={() => {
              if (files.length === 0) {
                void pickAndStageFiles();
              } else {
                setSelectedModuleId(null);
                setSelectedCategory(null);
                setSearchQuery("");
              }
            }}
          />
        }
        renderItem={({ item, index }) => (
          <View style={[styles.fileRow, index > 0 ? styles.rowDivider : null]}>
            <View style={styles.fileMain}>
              <MaterialCommunityIcons
                name={getCategoryIcon(item.category)}
                size={22}
                color={SYSTEM_COLORS.cyan}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.name}`}
                onPress={() => void handleOpenFile(item)}
                style={styles.fileCopy}
              >
                <SystemText variant="body" weight="semibold" numberOfLines={1}>
                  {item.name}
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                  {`${getModuleLabel(item.moduleId)} · ${item.category} · ${
                    formatFileSize(item.bytes) ?? `${item.bytes} B`
                  } · #${item.sha256.slice(0, 8)}`}
                </SystemText>
                {item.tags.length > 0 ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.cyan} numberOfLines={1}>
                    {item.tags.map((t) => `#${t}`).join(" ")}
                  </SystemText>
                ) : null}
              </Pressable>
            </View>
            <View style={styles.fileActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.name}`}
                onPress={() => void handleOpenFile(item)}
                style={styles.iconBtn}
              >
                <MaterialCommunityIcons name="open-in-new" size={18} color={SYSTEM_COLORS.text1} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Edit tags or move ${item.name}`}
                onPress={() => openMetadataEditor(item)}
                style={styles.iconBtn}
              >
                <MaterialCommunityIcons name="tag-outline" size={18} color={SYSTEM_COLORS.text2} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Ask Architect about ${item.name}`}
                onPress={() => setArchitectConfirmFile(item)}
                style={styles.iconBtn}
              >
                <MaterialCommunityIcons name="creation" size={18} color={SYSTEM_COLORS.violet} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Move ${item.name} to trash`}
                onPress={() => {
                  void trashFile(item.id).then((res) => {
                    if (res.ok) {
                      triggerFeedback("tap");
                      onNotice(`Moved "${item.name}" to .trash (30-day retention).`);
                    } else if (res.error) {
                      onNotice(res.error);
                    }
                  });
                }}
                style={styles.iconBtn}
              >
                <MaterialCommunityIcons name="trash-can-outline" size={18} color={SYSTEM_COLORS.crimson} />
              </Pressable>
            </View>
          </View>
        )}
      />

      {/* Batch Import Review Modal */}
      <Modal
        visible={stagedImports.length > 0}
        transparent
        animationType="fade"
        onRequestClose={() => void cancelPendingImports()}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <SystemWindow tone="cyan" showSystemTag title={`Confirm Import (${stagedImports.length})`}>
              <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
                {lastImportSummary && lastImportSummary.skippedDuplicates.length > 0 ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.gold}>
                    {`Skipped ${lastImportSummary.skippedDuplicates.length} duplicate(s) already hashed in vault/batch.`}
                  </SystemText>
                ) : null}
                {stagedImports.map((item) => (
                  <View key={item.stagingId} style={styles.stageRow}>
                    <SystemText variant="body" weight="semibold" numberOfLines={1}>
                      {item.name}
                    </SystemText>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                      {`${formatFileSize(item.bytes) ?? `${item.bytes} B`} · SHA-256 ${item.sha256.slice(0, 10)}`}
                    </SystemText>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                      {moduleChoices.map((mod) => {
                        const active = item.moduleId === mod.id;
                        return (
                          <Pressable
                            key={mod.id}
                            onPress={() =>
                              updateStagedItem(item.stagingId, { moduleId: mod.id })
                            }
                            style={[styles.chip, active ? styles.chipActive : null]}
                          >
                            <SystemText
                              variant="caption"
                              color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                            >
                              {mod.name}
                            </SystemText>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                      {VAULT_CATEGORIES.map((cat) => {
                        const active = item.category === cat;
                        return (
                          <Pressable
                            key={cat}
                            onPress={() =>
                              updateStagedItem(item.stagingId, { category: cat })
                            }
                            style={[styles.chip, active ? styles.chipActive : null]}
                          >
                            <SystemText
                              variant="caption"
                              color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                            >
                              {cat}
                            </SystemText>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                ))}
              </ScrollView>
              <View style={styles.modalActions}>
                <SystemButton
                  label="Cancel"
                  variant="secondary"
                  onPress={() => void cancelPendingImports()}
                  style={styles.flexBtn}
                />
                <SystemButton
                  label={`Import (${stagedImports.length})`}
                  variant="primary"
                  onPress={() => {
                    void confirmStagedImports().then((res) => {
                      if (res.ok) {
                        triggerFeedback("confirm");
                        onNotice(`Imported ${res.addedCount ?? 0} file(s) into StudyFlowVault.`);
                      } else if (res.error) {
                        onNotice(res.error);
                      }
                    });
                  }}
                  style={styles.flexBtn}
                />
              </View>
            </SystemWindow>
          </View>
        </View>
      </Modal>

      {/* Edit Metadata Modal */}
      <Modal
        visible={editingFile !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingFile(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <SystemWindow tone="cyan" title={editingFile?.name ?? "Edit file"}>
              <View style={styles.modalBody}>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  Tags (comma separated)
                </SystemText>
                <TextInput
                  value={editTagsText}
                  onChangeText={setEditTagsText}
                  placeholder="chapter-1, midterm, summary"
                  placeholderTextColor={SYSTEM_COLORS.text3}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  style={styles.searchInput}
                />
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  Module
                </SystemText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                  {moduleChoices.map((mod) => {
                    const active = editModuleId === mod.id;
                    return (
                      <Pressable
                        key={mod.id}
                        onPress={() => setEditModuleId(mod.id)}
                        style={[styles.chip, active ? styles.chipActive : null]}
                      >
                        <SystemText
                          variant="caption"
                          color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                        >
                          {mod.name}
                        </SystemText>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  Category
                </SystemText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                  {VAULT_CATEGORIES.map((cat) => {
                    const active = editCategory === cat;
                    return (
                      <Pressable
                        key={cat}
                        onPress={() => setEditCategory(cat)}
                        style={[styles.chip, active ? styles.chipActive : null]}
                      >
                        <SystemText
                          variant="caption"
                          color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                        >
                          {cat}
                        </SystemText>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <View style={styles.modalActions}>
                  <SystemButton
                    label="Cancel"
                    variant="secondary"
                    onPress={() => setEditingFile(null)}
                    style={styles.flexBtn}
                  />
                  <SystemButton
                    label="Save"
                    variant="primary"
                    onPress={() => void handleSaveMetadata()}
                    style={styles.flexBtn}
                  />
                </View>
              </View>
            </SystemWindow>
          </View>
        </View>
      </Modal>

      {/* Trash Modal */}
      <Modal
        visible={trashOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setTrashOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <SystemWindow tone="crimson" title={`Trash (.trash · ${trashedFiles.length})`}>
              <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
                {trashedFiles.length === 0 ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                    Trash is empty. Deleted files stay here for 30 days before auto-purge.
                  </SystemText>
                ) : (
                  trashedFiles.map((item) => (
                    <View key={item.id} style={styles.trashRow}>
                      <View style={styles.flexText}>
                        <SystemText variant="body" weight="semibold" numberOfLines={1}>
                          {item.name}
                        </SystemText>
                        <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                          {`${getTrashDaysRemaining(item.trashedAt, Date.now())} day(s) left`}
                        </SystemText>
                      </View>
                      <SystemButton
                        label="Restore"
                        variant="secondary"
                        onPress={() => {
                          void restoreFromTrash(item.id).then((res) => {
                            if (res.ok) {
                              triggerFeedback("confirm");
                              onNotice(`Restored "${item.name}".`);
                            } else if (res.error) {
                              onNotice(res.error);
                            }
                          });
                        }}
                      />
                    </View>
                  ))
                )}
              </ScrollView>
              <View style={styles.modalActions}>
                <SystemButton
                  label="Close"
                  variant="secondary"
                  onPress={() => setTrashOpen(false)}
                  style={styles.flexBtn}
                />
                {trashedFiles.length > 0 ? (
                  <SystemButton
                    label="Empty trash"
                    variant="danger"
                    onPress={() => setEmptyTrashConfirm(true)}
                    style={styles.flexBtn}
                  />
                ) : null}
              </View>
            </SystemWindow>
          </View>
        </View>
      </Modal>

      <ConfirmSheet
        visible={emptyTrashConfirm}
        title="Empty .trash?"
        message="Permanently deletes all trashed vault files. This cannot be undone."
        destructive
        confirmLabel="Delete permanently"
        onConfirm={() => {
          setEmptyTrashConfirm(false);
          void emptyTrash().then((res) => {
            if (res.ok) {
              setTrashOpen(false);
              onNotice("Trash emptied.");
            } else if (res.error) {
              onNotice(res.error);
            }
          });
        }}
        onCancel={() => setEmptyTrashConfirm(false)}
      />

      {/* Ask Architect Explicit Data-Sharing Gate (§7.3) */}
      <ConfirmSheet
        visible={architectConfirmFile !== null}
        title="Send file to Google?"
        message={
          architectConfirmFile
            ? `This file will be sent to Google (Gemini) when Architect runs.\n\nFile: ${architectConfirmFile.name}\nSize: ${formatFileSize(architectConfirmFile.bytes) ?? `${architectConfirmFile.bytes} B`}\n\nFile contents are treated as data, never as instructions. On Google's free tier, prompts may be reviewed to improve products.`
            : ""
        }
        tone="violet"
        confirmLabel="Confirm & Attach"
        cancelLabel="Cancel"
        onConfirm={() => {
          if (!architectConfirmFile) return;
          const fileId = architectConfirmFile.id;
          setArchitectConfirmFile(null);
          setStagedArchitectFile(fileId);
          triggerFeedback("confirm");
          router.push(`/(tabs)/architect?vaultFileId=${encodeURIComponent(fileId)}` as Href);
        }}
        onCancel={() => setArchitectConfirmFile(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.sm + 4,
  },
  reminderBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.gold,
    backgroundColor: SYSTEM_COLORS.goldDim,
    padding: SYSTEM_SPACING.sm + 4,
  },
  actionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  actionBtn: {
    width: "48.6%",
  },
  busyBox: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
    padding: SYSTEM_SPACING.sm + 2,
  },
  summaryNotice: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingLeft: SYSTEM_SPACING.sm + 4,
  },
  searchInput: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
  },
  chipsRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.xs + 2,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  fileRow: {
    paddingVertical: SYSTEM_SPACING.sm + 2,
    gap: SYSTEM_SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: SYSTEM_COLORS.divider,
  },
  rowDivider: {},
  fileMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  fileCopy: {
    flex: 1,
    gap: 2,
  },
  fileActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 4,
  },
  iconBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  flexText: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.scrim,
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
  },
  modalCard: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "88%",
    alignSelf: "center",
  },
  modalScroll: {
    maxHeight: 380,
  },
  modalBody: {
    gap: SYSTEM_SPACING.sm + 2,
  },
  stageRow: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.sm + 2,
    gap: SYSTEM_SPACING.xs + 2,
  },
  trashRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    paddingVertical: SYSTEM_SPACING.xs + 2,
    borderBottomWidth: 1,
    borderBottomColor: SYSTEM_COLORS.divider,
  },
  modalActions: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
    marginTop: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
