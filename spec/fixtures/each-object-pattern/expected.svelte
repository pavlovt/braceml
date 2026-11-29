<ul>
  {#each items as { id, name } (id)}
    <li>{name}</li>
  {/each}
  {#each items as { id, tags: [first] }, i}
    <li>{i}: {first}</li>
  {:else}
    <li>None</li>
  {/each}
</ul>
