import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../app/AuthProvider";
import type { FormValues } from "../../components/EntitySection";
import { EntitySection } from "../../components/EntitySection";
import { PageHeaderSlot } from "../../components/PageHeaderSlot";
import { useI18n } from "../../lib/i18n";
import { deleteEntity, saveEntity } from "../../lib/inventory";
import type { CommandTemplate, ServerActionConfig } from "../../lib/remote";
import {
  getCommandTemplates,
  getServerActionConfigs,
  saveServerAction,
} from "../../lib/remote";
import { useIsSystemAdmin } from "../../lib/useServerAccess";

export function CommandsPage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const csrf = session?.csrfToken ?? "";
  const queryClient = useQueryClient();
  const isSystemAdmin = useIsSystemAdmin();

  const templates = useQuery({
    queryKey: ["command-templates"],
    queryFn: getCommandTemplates,
    retry: false,
  });

  const serverActions = useQuery({
    queryKey: ["server-actions", "config"],
    queryFn: getServerActionConfigs,
    enabled: isSystemAdmin,
    retry: false,
  });

  const save = async (row: CommandTemplate | null, values: FormValues) => {
    await saveEntity(
      "/api/command-templates",
      row?.id ?? null,
      {
        name: values.name,
        description: values.description,
        script: values.script,
        requiresSudo: values.requiresSudo === "true",
      },
      csrf,
    );
    await queryClient.invalidateQueries({ queryKey: ["command-templates"] });
  };

  const remove = async (row: CommandTemplate) => {
    await deleteEntity(`/api/command-templates/${row.id}`, csrf);
    await queryClient.invalidateQueries({ queryKey: ["command-templates"] });
  };

  const saveAction = async (
    row: ServerActionConfig | null,
    values: FormValues,
  ) => {
    let parameterValues: Record<string, string>;
    try {
      parameterValues = values.parameterValues
        ? (JSON.parse(values.parameterValues) as Record<string, string>)
        : {};
    } catch {
      throw new Error(t("applications.invalidParameterValues"));
    }

    const commandTemplateId = values.commandTemplateId
      ? Number(values.commandTemplateId)
      : null;
    await saveServerAction(
      row?.id ?? null,
      {
        label: values.label,
        order: Number(values.order || 0),
        commandTemplateId,
        customScript: commandTemplateId ? null : values.customScript,
        parameterValues,
        requiresConfirmation: values.requiresConfirmation === "true",
        requiresSudo: values.requiresSudo === "true",
      },
      csrf,
    );
    await queryClient.invalidateQueries({ queryKey: ["server-actions"] });
  };

  const removeAction = async (row: ServerActionConfig) => {
    await deleteEntity(`/api/server-actions/${row.id}`, csrf);
    await queryClient.invalidateQueries({ queryKey: ["server-actions"] });
  };

  return (
    <section className="space-y-4">
      <PageHeaderSlot
        title={t("commands.title")}
        description={t("commands.description")}
      />
      <EntitySection
        rows={templates.data?.items}
        columns={[
          { key: "name", label: t("common.name"), render: (row) => row.name },
          {
            key: "description",
            label: t("common.description"),
            render: (row) => row.description,
          },
          {
            key: "placeholderCount",
            label: "Placeholder",
            render: (row) => row.placeholderCount,
          },
          {
            key: "requiresSudo",
            label: t("commands.requiresSudoShort"),
            render: (row) =>
              row.requiresSudo ? t("common.yes") : t("common.no"),
          },
        ]}
        fields={[
          { name: "name", label: t("common.name"), required: true },
          { name: "description", label: t("common.description") },
          { name: "script", label: "Script", type: "textarea", required: true },
          {
            name: "requiresSudo",
            label: t("commands.requiresSudo"),
            type: "checkbox",
          },
        ]}
        empty={{
          name: "",
          description: "",
          script: "",
          requiresSudo: "false",
        }}
        toForm={(row) => ({
          name: row.name,
          description: row.description,
          script: row.script,
          requiresSudo: String(row.requiresSudo),
        })}
        canWrite
        onSave={save}
        onDelete={remove}
        createLabel={t("commands.create")}
      />
      {isSystemAdmin && (
        <EntitySection
          title={t("servers.serverActionsTitle")}
          rows={serverActions.data}
          columns={[
            {
              key: "label",
              label: t("common.label"),
              render: (row) => row.label,
            },
            {
              key: "order",
              label: t("applications.order"),
              render: (row) => row.order,
            },
            {
              key: "commandTemplateName",
              label: t("applications.command"),
              render: (row) =>
                row.commandTemplateName ?? t("applications.customScript"),
            },
            {
              key: "requiresConfirmation",
              label: t("applications.confirmation"),
              render: (row) =>
                row.requiresConfirmation ? t("common.yes") : "",
            },
            {
              key: "requiresSudo",
              label: t("applications.sudo"),
              render: (row) => (row.requiresSudo ? t("common.yes") : ""),
            },
          ]}
          fields={[
            {
              name: "label",
              label: t("common.label"),
              required: true,
            },
            {
              name: "order",
              label: t("applications.order"),
              type: "number",
            },
            {
              name: "commandTemplateId",
              label: t("applications.baseCommand"),
              type: "select",
              options:
                templates.data?.items.map((template: CommandTemplate) => ({
                  value: String(template.id),
                  label: template.name,
                })) ?? [],
            },
            {
              name: "customScript",
              label: t("applications.customScriptLabel"),
              type: "textarea",
            },
            {
              name: "parameterValues",
              label: t("applications.parameterValues"),
              type: "textarea",
            },
            {
              name: "requiresConfirmation",
              label: t("applications.requiresConfirmation"),
              type: "checkbox",
            },
            {
              name: "requiresSudo",
              label: t("applications.requiresSudo"),
              type: "checkbox",
            },
          ]}
          empty={{
            label: "",
            order: "0",
            commandTemplateId: "",
            customScript: "",
            parameterValues: "{}",
            requiresConfirmation: "false",
            requiresSudo: "false",
          }}
          toForm={(row) => ({
            label: row.label,
            order: String(row.order),
            commandTemplateId: row.commandTemplateId
              ? String(row.commandTemplateId)
              : "",
            customScript: row.customScript ?? "",
            parameterValues: JSON.stringify(row.parameterValues),
            requiresConfirmation: String(row.requiresConfirmation),
            requiresSudo: String(row.requiresSudo),
          })}
          canWrite={isSystemAdmin}
          onSave={saveAction}
          onDelete={removeAction}
          createLabel={t("applications.createAction")}
        />
      )}
    </section>
  );
}
