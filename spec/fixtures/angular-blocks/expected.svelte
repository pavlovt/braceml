{#if items.length > 0}
  {@const total = items.length}
  <p>{total} items</p>
  <ul>
    {#each items as item, i (item.id)}
      <li>{i}: {item.name}</li>
    {:else}
      <li>None</li>
    {/each}
  </ul>
{:else if loading}
  <p>Loading</p>
{:else}
  <p>Empty</p>
{/if}
{#if (mode) === ('grid')}
  <p>Grid</p>
{:else}
  <p>List</p>
{/if}
{#each tags as tag}
  <span>{tag}</span>
{/each}
<div class="content">
  {@html body}
</div>
