{#each { length: 3 }, i}
  <Skeleton row={i} />
{/each}
{#each { length: n } as _, i}
  <span>{i}</span>
{/each}
{#each items}
  <hr>
{/each}
