import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "../../app/AuthProvider";
import type { FormValues } from "../../components/EntitySection";
import { EntitySection } from "../../components/EntitySection";
import { PageHeaderSlot } from "../../components/PageHeaderSlot";
import { SearchForm } from "../../components/page";
import { RecordCard } from "../../components/RecordCard";
import type {
  AdminGroup,
  AdminRole,
  EnvironmentGroupRole,
} from "../../lib/admin";
import { getEnvironmentGroupRoles, getGroups, getRoles } from "../../lib/admin";
import { apiFetch } from "../../lib/api";
import { includesText, startsWithValue } from "../../lib/filter";
import { useI18n } from "../../lib/i18n";
import type {
  Environment,
  Paged,
  Provider,
  ProviderEnvironment,
} from "../../lib/inventory";
import { deleteEntity, paged, saveEntity } from "../../lib/inventory";
import { useQueryFilter } from "../../lib/useQueryFilter";
import { useIsSystemAdmin } from "../../lib/useServerAccess";

export function EnvironmentsPage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const csrf = session?.csrfToken ?? "";
  const isAdmin = useIsSystemAdmin();
  const queryClient = useQueryClient();
  const { search, setSearch, q, setQ } = useQueryFilter();

  const environments = useQuery({
    queryKey: ["environments", q],
    queryFn: () => paged<Environment>("/api/environments", q),
  });

  const save = async (row: Environment | null, values: FormValues) => {
    await saveEntity(
      "/api/environments",
      row?.id ?? null,
      { name: values.name, description: values.description },
      csrf,
    );
    await queryClient.invalidateQueries({ queryKey: ["environments"] });
  };

  return (
    <section className="space-y-4">
      <PageHeaderSlot
        title={t("environments.title")}
        description={t("environments.description")}
      />
      <SearchForm
        value={search}
        onChange={setSearch}
        onSubmit={() => setQ(search)}
      />
      <EntitySection
        rows={environments.data?.items}
        columns={[
          {
            key: "name",
            label: t("common.name"),
            render: (row) => row.name,
            filter: (row, value) => includesText(row.name, value),
          },
          {
            key: "description",
            label: t("common.description"),
            render: (row) => row.description,
            filter: (row, value) => includesText(row.description, value),
          },
          {
            key: "providerCount",
            label: t("common.provider"),
            render: (row) => row.providerCount,
            filter: (row, value) => startsWithValue(row.providerCount, value),
          },
        ]}
        fields={[
          { name: "name", label: t("common.name"), required: true },
          {
            name: "description",
            label: t("common.description"),
            type: "textarea",
          },
        ]}
        empty={{ name: "", description: "" }}
        toForm={(row) => ({ name: row.name, description: row.description })}
        canWrite={isAdmin}
        onSave={save}
        rowHref={(row) => `/environments/${row.id}`}
        createLabel={t("environments.create")}
      />
    </section>
  );
}

export function EnvironmentDetailPage() {
  const { id } = useParams();
  const environmentId = Number(id);
  const { session } = useAuth();
  const { language, t } = useI18n();
  const csrf = session?.csrfToken ?? "";
  const isAdmin = useIsSystemAdmin();
  const queryClient = useQueryClient();

  const environment = useQuery({
    queryKey: ["environments", "detail", environmentId],
    queryFn: () => apiFetch<Environment>(`/api/environments/${environmentId}`),
    enabled: Number.isInteger(environmentId),
  });

  const providers = useQuery({
    queryKey: ["providers", "options"],
    queryFn: () => paged<Provider>("/api/providers"),
  });

  const groups = useQuery({
    queryKey: ["groups", "options"],
    queryFn: getGroups,
  });
  const roles = useQuery({
    queryKey: ["roles", "options", language],
    queryFn: () => getRoles(language),
  });

  const links = useQuery({
    queryKey: ["provider-environments", "environment", environmentId],
    queryFn: () =>
      apiFetch<Paged<ProviderEnvironment>>(
        `/api/provider-environments?environmentId=${environmentId}&pageSize=200`,
      ),
    enabled: Number.isInteger(environmentId),
  });

  // Group roles hang off the environment's provider links, not the
  // environment id: query each link by its own provider-environment id.
  const linkItems = links.data?.items ?? [];
  const roleQueries = useQueries({
    queries: linkItems.map((link) => ({
      queryKey: ["provider-environment-group-roles", link.id],
      queryFn: () => getEnvironmentGroupRoles(link.id),
    })),
  });
  const rolesError =
    links.error ?? roleQueries.find((query) => query.error)?.error ?? null;
  const rolesPending =
    links.isPending || roleQueries.some((query) => query.isPending);
  const roleRows = rolesError
    ? []
    : rolesPending
      ? undefined
      : roleQueries.flatMap((query) => query.data?.items ?? []);
  const providerNames = new Map(
    linkItems.map((link) => [link.id, link.providerName]),
  );
  const defaultProviderEnvironmentId =
    linkItems.length === 1 ? String(linkItems[0].id) : "";

  const [edit, setEdit] = useState({ name: "", description: "" });
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!environment.data) return;
    setEdit({
      name: environment.data.name,
      description: environment.data.description,
    });
  }, [environment.data]);

  const saveEnvironment = async () => {
    if (!environment.data) return;
    setMessage(null);
    try {
      await saveEntity(
        "/api/environments",
        environment.data.id,
        { name: edit.name, description: edit.description },
        csrf,
      );
      await queryClient.invalidateQueries({ queryKey: ["environments"] });
      setMessage(t("environments.updated"));
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : t("common.saveError"),
      );
    }
  };

  const saveLink = async (
    row: ProviderEnvironment | null,
    values: FormValues,
  ) => {
    await saveEntity(
      "/api/provider-environments",
      row?.id ?? null,
      {
        providerId: Number(values.providerId),
        environmentId,
      },
      csrf,
    );
    await queryClient.invalidateQueries({
      queryKey: ["provider-environments"],
    });
    await queryClient.invalidateQueries({
      queryKey: ["provider-environment-group-roles"],
    });
  };

  const removeLink = async (row: ProviderEnvironment) => {
    await deleteEntity(`/api/provider-environments/${row.id}`, csrf);
    await queryClient.invalidateQueries({
      queryKey: ["provider-environments"],
    });
    await queryClient.invalidateQueries({
      queryKey: ["provider-environment-group-roles"],
    });
  };

  const saveGroupRole = async (
    _row: EnvironmentGroupRole | null,
    values: FormValues,
  ) => {
    const providerEnvironmentId = Number(values.providerEnvironmentId);
    await saveEntity(
      `/api/provider-environments/${providerEnvironmentId}/group-roles`,
      null,
      { groupId: Number(values.groupId), roleId: Number(values.roleId) },
      csrf,
    );
    await queryClient.invalidateQueries({
      queryKey: ["provider-environment-group-roles", providerEnvironmentId],
    });
  };

  const removeGroupRole = async (row: EnvironmentGroupRole) => {
    await deleteEntity(
      `/api/provider-environments/${row.providerEnvironmentId}/group-roles/${row.id}`,
      csrf,
    );
    await queryClient.invalidateQueries({
      queryKey: ["provider-environment-group-roles", row.providerEnvironmentId],
    });
  };

  return (
    <section className="space-y-4">
      <PageHeaderSlot
        title={environment.data?.name ?? t("environments.detail")}
      />
      <RecordCard
        title={t("common.record")}
        fields={[
          { name: "name", label: t("common.name"), required: true },
          {
            name: "description",
            label: t("common.description"),
            type: "textarea",
          },
        ]}
        values={edit}
        onChange={setEdit}
        canWrite={isAdmin}
        onSubmit={() => void saveEnvironment()}
        message={message}
      />
      <EntitySection
        title={t("environments.linkedProviders")}
        rows={links.data?.items}
        columns={[
          {
            key: "providerName",
            label: t("common.provider"),
            render: (row) => row.providerName,
          },
          {
            key: "serverCount",
            label: t("common.server"),
            render: (row) => row.serverCount,
          },
        ]}
        fields={[
          {
            name: "providerId",
            label: t("common.provider"),
            type: "select",
            required: true,
            options:
              providers.data?.items.map((provider) => ({
                value: String(provider.id),
                label: provider.name,
              })) ?? [],
          },
        ]}
        empty={{ providerId: "" }}
        toForm={(row) => ({ providerId: String(row.providerId) })}
        canWrite={isAdmin}
        onSave={saveLink}
        onDelete={removeLink}
        createLabel={t("environments.linkProvider")}
      />
      {rolesError && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700"
        >
          {rolesError instanceof Error
            ? rolesError.message
            : t("common.operationError")}
        </p>
      )}
      <EntitySection
        title={t("environments.roles")}
        rows={roleRows}
        columns={[
          {
            key: "providerName",
            label: t("common.provider"),
            render: (row) =>
              providerNames.get(row.providerEnvironmentId) ??
              `#${row.providerEnvironmentId}`,
          },
          {
            key: "groupName",
            label: t("common.group"),
            render: (row) => row.groupName,
          },
          {
            key: "roleName",
            label: t("common.role"),
            render: (row) => row.roleName,
          },
        ]}
        fields={[
          {
            name: "providerEnvironmentId",
            label: t("common.provider"),
            type: "select",
            required: true,
            options: linkItems.map((link) => ({
              value: String(link.id),
              label: link.providerName,
            })),
          },
          {
            name: "groupId",
            label: t("common.group"),
            type: "select",
            required: true,
            options:
              groups.data?.items.map((group: AdminGroup) => ({
                value: String(group.id),
                label: group.name,
              })) ?? [],
          },
          {
            name: "roleId",
            label: t("common.role"),
            type: "select",
            required: true,
            options:
              roles.data?.items
                .filter((role: AdminRole) => role.scopeEnum === "Environment")
                .map((role) => ({
                  value: String(role.id),
                  label: role.label,
                })) ?? [],
          },
        ]}
        empty={{
          providerEnvironmentId: defaultProviderEnvironmentId,
          groupId: "",
          roleId: "",
        }}
        toForm={() => ({})}
        canWrite={isAdmin}
        canEditRow={() => false}
        onSave={saveGroupRole}
        onDelete={removeGroupRole}
        createLabel={t("environments.assignRole")}
      />
    </section>
  );
}
