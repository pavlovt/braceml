<p v-if="loading">Loading</p>
<p v-else-if="users.length == 0" class="muted">No users</p>
<p v-else>{{ users.length }} users</p>
<p v-if="user && user.admin" class="admin">Admin {{ user.name }}</p>
