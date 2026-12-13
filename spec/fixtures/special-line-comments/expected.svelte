{#each items as item}
  {@const label = item.name}
  <p>{label}</p>
{/each}
<p>
  {@html raw}
</p>
