<!-- 9d324126-7ca9-4572-8de6-472e52bb012b 5005b8fa-5d40-4770-ae3f-75458d1bbc43 -->
# Make Register Form Box Smaller

## Problem

The register form box is too large and positioned at the bottom of the page, reaching the footer area.

## Solution

Adjust the CSS in `css/register.css` to make the form box more compact:

1. **Reduce form box padding** - Change `.register` padding from `1.5rem` to `1rem` (lines 33-46)

2. **Reduce input field padding** - Change input/select padding from `5px` to `4px` (lines 92-99)

3. **Reduce grid gaps** - Change form grid gap from `4px` to `3px` (lines 60-65)

4. **Reduce heading spacing** - Further reduce h2 and h3 margins (lines 255-266)

5. **Reduce max-width** - Change `.register` max-width from `820px` to `750px` to make the box narrower (line 39)

6. **Adjust input font size** - Reduce from `13px` to `12px` for more compact appearance (line 98)

This will create a noticeably smaller, more compact form box that won't extend to the footer.