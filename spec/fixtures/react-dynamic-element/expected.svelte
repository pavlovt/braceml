<svelte:element class="card" this={tag}>Title</svelte:element>
<ul>
  {#each items as item (item.id)}
    <li>
      <svelte:element this={item.tag} {...item.props}>
        <span>{item.name}</span>
      </svelte:element>
    </li>
  {/each}
</ul>
