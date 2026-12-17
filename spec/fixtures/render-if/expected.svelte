{#if loading}
  <p>Loading</p>
{:else if users.length == 0}
  <p class="muted">No users</p>
{:else}
  <p>{users.length} users</p>
{/if}
{#if user && user.admin}
  <p class="admin">Admin {user.name}</p>
{/if}
