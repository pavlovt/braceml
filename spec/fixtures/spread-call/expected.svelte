<form {...createPost}>
  <input {...createPost.fields.title.as('text')}>
  <input class="wide" {...fields[name]?.as("email", { required: true })}>
</form>
