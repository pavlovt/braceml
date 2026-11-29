<DataTable rows={rows}>
  {#snippet header()}
    <th>Name</th>
  {/snippet}
  {#snippet row(item, index)}
    <td>{index}: {item.name}</td>
  {/snippet}
  <p>Default content</p>
</DataTable>
<footer>
  {@render children()}
  {@render actions(item, index)}
</footer>
