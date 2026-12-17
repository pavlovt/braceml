<ul>
  {#each rows as row, i (row.id)}
    <li>{i}: {row.label}</li>
  {:else}
    <li class="empty">Nothing</li>
  {/each}
</ul>
{#each groups as group}
  <h2>{group.title}</h2>
  {#each group.items as item}
    <p>{item}</p>
  {/each}
{/each}
