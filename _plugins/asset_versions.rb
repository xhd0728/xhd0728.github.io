# frozen_string_literal: true

require "digest"

# Hash the bytes browsers actually receive, after Sass compilation. Fingerprint
# fonts first so a changed font also invalidates the stylesheet that references it.
Jekyll::Hooks.register :site, :post_render do |site|
  next unless Jekyll.env == "production"

  versions = {}
  site.static_files.each do |file|
    next unless file.url.match?(%r{\A/assets/(?:js/[^/]+\.js|fonts/[^/]+\.woff2)\z})

    versions[file.url] = Digest::SHA256.file(file.path).hexdigest[0, 12]
  end

  css = site.pages.find { |page| page.url == "/assets/css/main.css" }
  css.output = css.output.gsub(%r{\.\./fonts/([\w-]+\.woff2)}) do |path|
    "#{path}?v=#{versions.fetch("/assets/fonts/#{Regexp.last_match(1)}")}"
  end
  versions[css.url] = Digest::SHA256.hexdigest(css.output)[0, 12]

  assets = Regexp.union(versions.keys)
  site.pages.each do |page|
    next unless page.output_ext == ".html"

    page.output = page.output.gsub(/(?:#{assets})(?=")/) do |path|
      "#{path}?v=#{versions.fetch(path)}"
    end
  end
end
