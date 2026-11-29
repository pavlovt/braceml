{#snippet row<T>(item: T)}
  <li>{item}</li>
{/snippet}
<List items={xs}>
  {#snippet cell<T extends object>(value: T)}
    <td>{value}</td>
  {/snippet}
</List>
<ul>
  {@render row(x)}
</ul>
