const { buildApp } = require('./lambda');

const port = Number(process.env.PORT || 3000);

buildApp().listen(port, () => {
  console.log(`files api listening on ${port}`);
});
