<form {...createPost}>
  <input {...createPost.fields.title.as('text')}>
  <input {...fields[name]?.as("email", { required: true })} class="wide">
</form>
