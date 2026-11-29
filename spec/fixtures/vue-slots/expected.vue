<DataTable :rows="rows">
  <template #header>
    <th>Name</th>
  </template>
  <template #row="{ item, index }">
    <td>{{ index }}: {{ item.name }}</td>
  </template>
  <p>Default content</p>
</DataTable>
<footer>
  <slot />
  <slot name="actions" v-bind="{ item, index }" />
</footer>
