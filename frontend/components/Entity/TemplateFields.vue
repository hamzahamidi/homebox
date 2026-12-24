<template>
  <fieldset v-if="form" data-template-fields class="min-w-0">
    <legend class="mb-2 text-sm font-medium">
      {{ $t("components.template.form.custom_fields") }}
    </legend>
    <FormRoot :registry="registry" />
  </fieldset>
  <p v-else role="alert" class="text-sm text-destructive">
    {{ $t("components.template.toast.load_failed") }}
  </p>
</template>

<script setup lang="ts">
  import { createJsonSchemaAdapter } from "@texaryn/schema-json";
  import { createDefaultRegistry, FormRoot, provideFormRuntime, useForm } from "@texaryn/vue";
  import type { EntityFieldData, TemplateField } from "~~/lib/api/types/data-contracts";

  const props = defineProps<{
    fields: TemplateField[];
    importedFields: EntityFieldData[];
  }>();

  const templateNames = new Set(props.fields.map(field => field.name));
  const importedNames = new Set(props.importedFields.filter(field => field.type === "text").map(field => field.name));
  const fields: EntityFieldData[] = [
    ...props.importedFields,
    ...props.fields
      .filter(field => !importedNames.has(field.name))
      .map(field => ({
        id: field.id,
        name: field.name,
        type: field.type,
        textValue: field.textValue,
        numberValue: field.numberValue ?? 0,
        booleanValue: field.booleanValue ?? false,
      })),
  ];
  // The API matches overrides by name and type. Each editable row needs its
  // own form key because field names can repeat or contain pointer separators.
  const inputs = new Map(
    fields.flatMap((field, index) =>
      field.type === "text" && templateNames.has(field.name) ? [[field, `field${index}`] as const] : []
    )
  );
  const schema = {
    type: "object",
    properties: Object.fromEntries([...inputs].map(([field, key]) => [key, { type: "string", title: field.name }])),
  };
  const initialData = Object.fromEntries([...inputs].map(([field, key]) => [key, field.textValue ?? ""]));
  const ready = ref(false);
  defineExpose({ ready, getFields });

  const adapter = await createJsonSchemaAdapter(schema).catch(() => null);
  const form = adapter ? useForm(adapter, { initialData }) : null;
  const registry = createDefaultRegistry();
  if (form) provideFormRuntime(form.runtime);
  ready.value = form !== null;

  function getFields(): EntityFieldData[] {
    const data = form?.runtime.data.getSnapshot() as Record<string, string | undefined> | undefined;
    return fields.map(field => {
      const key = inputs.get(field);
      return key && data ? { ...field, textValue: data[key] ?? "" } : field;
    });
  }
</script>

<style scoped>
  [data-template-fields] :deep(label) {
    @apply mb-1 mt-2 block px-1 text-sm font-medium;
  }

  [data-template-fields] :deep(input) {
    @apply h-10 w-full rounded-md border border-input bg-background px-3 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring;
  }
</style>
