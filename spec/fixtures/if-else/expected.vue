<Spinner v-if="loading" size="sm" />
<p v-else-if="users.length == 0" class="muted">No users</p>
<p v-else>{{ users.length }} users</p>
