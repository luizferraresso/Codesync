
'use strict';

const auth = require('../services/auth.service');
const { asyncHandler } = require('../utils/errors');

const register = asyncHandler(async (req, res) => {
  const user = await auth.register(req.body);

  req.user = user;

  res.status(201).json({
    data: user
  });
});

const registerGuide = asyncHandler(async (req, res) => {
  const user = await auth.registerGuide(req.body);

  res.status(201).json({
    data: {
      user,
      status_aprovacao: 'PENDENTE',
      message: 'Conta de guia criada. Para enviar à aprovação, entre com sua conta, abra Perfil → Área do guia, adicione ao menos uma foto e clique em Enviar para aprovação.'
    }
  });
});

const login = asyncHandler(async (req, res) => {
  const data = await auth.authenticate(req.body);

  res.set('Cache-Control', 'no-store');
  res.json({ data });
});

const verifyMfa = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const data = await require('../services/mfa.service').verify(req.body);
  req.user = data.user;
  res.json({ data });
});

const changePassword = asyncHandler(async (req, res) => {
  await auth.changePassword(req.user.id_usuario, req.body);

  res.status(204).end();
});

module.exports = {
  register,
  registerGuide,
  login,
  verifyMfa,
  changePassword
};
