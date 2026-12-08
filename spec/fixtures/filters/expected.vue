<h2 :title="`By ${upper(author)}`">{{ upper(title) }}</h2>
<p>{{ format(date, "short") }} · {{ truncate(strip(body), 120) }}</p>
<a :href="url(slug)">Read more</a>
<p>{{ truncate(tags.join(', '), sizes[0], '->') }} {{ 'a -> b' }}</p>
