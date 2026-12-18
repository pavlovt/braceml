<ul>
  {#each items as item (item.id)}
    {const total = $derived(item.price * item.qty)}
    {const { name, tags } = $derived(item)}
    {const open = $state({ on: false })}
    {@const plain = item.qty}
    <p>{name} {total} {plain} {tags.length} {open.on}</p>
  {/each}
</ul>
