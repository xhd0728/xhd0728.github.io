<div class='anchor' id='projects'></div>

## 🔨 Projects

{% for entry in site.data.projects %}
{% include research-card.html entry=entry folder="projects" %}
{% endfor %}
