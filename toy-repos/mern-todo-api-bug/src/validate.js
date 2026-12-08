// Input checks for todo requests.

function validateTitle(title) {
  if (typeof title !== "string" || title.trim() === "") {
    return "title must be a non-empty string";
  }
  if (title.length > 200) {
    return "title must be at most 200 characters";
  }
  return null;
}

module.exports = { validateTitle };
