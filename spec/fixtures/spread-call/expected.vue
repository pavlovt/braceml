<form v-bind="createPost">
  <input v-bind="createPost.fields.title.as('text')">
  <input class="wide" v-bind='fields[name]?.as("email", { required: true })'>
</form>
