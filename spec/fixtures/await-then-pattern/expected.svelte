{#await import('./Map.svelte')}
  <p>loading</p>
{:then { default: Map }}
  <Map clickable />
{:catch { message }}
  <p>{message}</p>
{/await}
