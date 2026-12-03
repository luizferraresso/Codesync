
import { lazy, Suspense, useEffect } from 'react';
import {
  HashRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom';

import { AuthProvider, useAuth } from './context/AuthContext';
import { CatalogProvider } from './context/CatalogContext';

import BottomNav from './components/BottomNav';
import Chatbot from './components/Chatbot';
import { ErrorNotice, Page } from './components/Page';

import SplashScreen from './screens/SplashScreen';
import OnboardingScreen from './screens/OnboardingScreen';
import LoginScreen from './screens/LoginScreen';
import VerifyMfaScreen from './screens/VerifyMfaScreen';
import RegisterScreen from './screens/RegisterScreen';
import GuideRegisterScreen from './screens/GuideRegisterScreen';

import {
  CatalogScreen,
  HotelDetailScreen,
  GuidesCatalogScreen,
  GuideDetailScreen,
} from './screens/CatalogScreens';

import {
  AccountScreen,
  EditAccountScreen,
  PasswordScreen,
} from './screens/AccountScreens';

import {
  DraftScreen,
  ReservationsListScreen,
} from './screens/ReservationScreens';

import ReservationDetailScreen from './screens/ReservationDetailScreen';
import UnavailableScreen from './screens/UnavailableScreen';
import { PaymentInfoScreen, PaymentStatusScreen } from './screens/PaymentScreens';
import {ForgotPasswordScreen,ResetPasswordScreen} from './screens/PasswordRecoveryScreens';

// Telas de uso ocasional (administração, áreas profissionais, auditoria e decisões) carregam sob demanda.
const AuditLogsScreen = lazy(() => import('./screens/AuditLogsScreen'));
const LegacyAuditScreen = lazy(() => import('./screens/LegacyAuditScreen'));
const workflow = () => import('./screens/WorkflowScreens');
const RefundScreen = lazy(() => workflow().then(m => ({ default: m.RefundScreen })));
const CasesScreen = lazy(() => workflow().then(m => ({ default: m.CasesScreen })));
const AdminWorkflowScreen = lazy(() => workflow().then(m => ({ default: m.AdminWorkflowScreen })));
const professional = () => import('./screens/ProfessionalScreens');
const HotelHomeScreen = lazy(() => professional().then(m => ({ default: m.HotelHomeScreen })));
const HotelApplicationScreen = lazy(() => professional().then(m => ({ default: m.HotelApplicationScreen })));
const ManagedHotelScreen = lazy(() => professional().then(m => ({ default: m.ManagedHotelScreen })));
const GuideAreaScreen = lazy(() => professional().then(m => ({ default: m.GuideAreaScreen })));
const AdminRegistrationsScreen = lazy(() => professional().then(m => ({ default: m.AdminRegistrationsScreen })));
const AdminRegistrationDetailScreen = lazy(() => professional().then(m => ({ default: m.AdminRegistrationDetailScreen })));

function RequireRoles({roles}:{roles:string[]}) {
  const {user}=useAuth();
  return user&&roles.includes(user.tipo_usuario)?<Outlet/>:<Page title="Acesso restrito" back="/app/profile"><ErrorNotice message="Sua conta não tem acesso a esta área."/></Page>;
}

function RequireAuth() {
  const { user, loading, unavailable, retry, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <p role="status" className="notice m-6">
        Verificando sua sessão...
      </p>
    );
  }

  if (unavailable) {
    return (
      <div className="p-6">
        <ErrorNotice
          message="Não foi possível verificar sua sessão. Tente novamente para continuar."
          retry={() => void retry()}
        />

        <button
          className="secondary-button w-full mt-4"
          onClick={() => logout()}
        >
          Voltar ao login
        </button>
      </div>
    );
  }

  return user ? (
    <Outlet key={user.id_usuario} />
  ) : (
    <Navigate
      to="/login"
      replace
      state={{ from: location.pathname + location.search }}
    />
  );
}

function Layout() {
  return (
    <div className="site-shell">
      <BottomNav />
      <Outlet />
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();

  return <ScrollReset pathname={pathname} />;
}

function ScrollReset({ pathname }: { pathname: string }) {
  useEffect(() => {
    window.scrollTo(0, 0);

    document
      .getElementById('main-content')
      ?.focus({ preventScroll: true });
  }, [pathname]);

  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <CatalogProvider>
          <ScrollToTop />
          <Chatbot />

          <div className="min-h-screen w-full bg-gray-50">
            <div className="relative w-full min-h-screen bg-gray-50">
              <button
                className="skip-link"
                onClick={() =>
                  document.getElementById('main-content')?.focus()
                }
              >
                Ir para o conteúdo
              </button>

              <main
                id="main-content"
                tabIndex={-1}
                className="outline-none w-full min-h-screen"
              >
                <Suspense fallback={<p role="status" className="notice m-6">Carregando…</p>}>
                <Routes>
                  <Route path="/" element={<SplashScreen />} />

                  <Route
                    path="/onboarding"
                    element={<OnboardingScreen />}
                  />

                  <Route
                    path="/login"
                    element={<LoginScreen />}
                  />

                  <Route
                    path="/register"
                    element={<RegisterScreen />}
                  />

                  <Route
                    path="/register/guia"
                    element={<GuideRegisterScreen />}
                  />

                  <Route
                    path="/forgot-password"
                    element={<ForgotPasswordScreen/>}
                  />
                  <Route path="/reset-password" element={<ResetPasswordScreen/>}/>

                  <Route
                    path="/verify-2fa"
                    element={<VerifyMfaScreen />}
                  />

                  <Route element={<Layout/>}>
                  <Route element={<RequireAuth/>}>
                    <Route element={<RequireRoles roles={['GUIA']}/> }>{['/guia','/guia/resumo','/guia/contratacoes','/guia/cadastro','/guia/fotos','/guia/situacao'].map(path=><Route key={path} path={path} element={<GuideAreaScreen/>}/>)}</Route>
                    <Route element={<RequireRoles roles={['CLIENTE','GESTOR_HOSPEDAGEM','ADMIN']}/> }>
                      <Route path="/hotel" element={<HotelHomeScreen/>}/>
                      <Route path="/hotel/cadastrar" element={<HotelApplicationScreen/>}/>
                      <Route path="/hotel/solicitacoes/:applicationId" element={<HotelApplicationScreen/>}/>
                    </Route>
                    <Route element={<RequireRoles roles={['GESTOR_HOSPEDAGEM','ADMIN']}/> }><Route path="/hotel/gerenciar/:hotelId" element={<ManagedHotelScreen/>}/></Route>
                  </Route>

                  </Route>
                  <Route path="/app" element={<Layout />}>
                    <Route
                      index
                      element={<Navigate to="home" replace />}
                    />

                    <Route
                      path="home"
                      element={<CatalogScreen />}
                    />

                    {/* "Explorar" duplicava o Início: os links antigos continuam funcionando por redirecionamento. */}
                    <Route path="explore" element={<Navigate to="/app/home" replace />} />
                    <Route path="search" element={<Navigate to="/app/home" replace />} />

                    <Route
                      path="hotel/:id"
                      element={<HotelDetailScreen />}
                    />

                    <Route
                      path="hotel/:id/rooms"
                      element={<HotelDetailScreen roomsOnly />}
                    />

                    <Route
                      path="hotel/:id/room/:roomId"
                      element={<HotelDetailScreen roomOnly />}
                    />

                    <Route
                      path="guides"
                      element={<GuidesCatalogScreen />}
                    />

                    <Route
                      path="guide/:id"
                      element={<GuideDetailScreen />}
                    />

                    <Route element={<RequireAuth />}>
                      {/* Favoritos são da conta: visitante entra e volta para esta tela. */}
                      <Route path="favorites" element={<CatalogScreen favoritesOnly />} />
                      <Route element={<RequireRoles roles={['ADMIN']}/> }>
                        <Route path="admin/cadastros" element={<AdminRegistrationsScreen/>}/>
                        <Route path="admin/workflows" element={<AdminWorkflowScreen/>}/>
                        <Route path="admin/cadastros/:domain/:recordId" element={<AdminRegistrationDetailScreen/>}/>
                      </Route>
                      <Route path="admin/logs" element={<AuditLogsScreen />} />
                      <Route path="admin/logs/legacy" element={<LegacyAuditScreen />} />
                      <Route
                        path="profile"
                        element={<AccountScreen />}
                      />

                      <Route
                        path="edit-profile"
                        element={<EditAccountScreen />}
                      />

                      <Route
                        path="security"
                        element={<PasswordScreen />}
                      />

                      <Route
                        path="reservations"
                        element={<ReservationsListScreen />}
                      />
                      <Route path="reservations/:id" element={<ReservationDetailScreen />} />
                      <Route path="refunds/:id" element={<RefundScreen/>}/>
                      <Route path="cases" element={<CasesScreen/>}/>

                      <Route
                        path="booking"
                        element={<DraftScreen />}
                      />

                      {/* Retorno do Checkout Pro: a tela consulta o backend; a URL não confirma nada. */}
                      <Route path="payment-status" element={<PaymentStatusScreen />} />
                    </Route>

                    <Route path="payment" element={<PaymentInfoScreen />} />

                    <Route
                      path="confirmation"
                      element={
                        <UnavailableScreen
                          title="Confirmação de reserva"
                          message="Nenhuma hospedagem foi confirmada por esta tela. Consulte seus rascunhos em Minhas reservas."
                        />
                      }
                    />

                    <Route
                      path="*"
                      element={<UnavailableScreen />}
                    />
                  </Route>

                  <Route
                    path="*"
                    element={
                      <UnavailableScreen
                        title="Página não encontrada"
                        message="Este endereço não corresponde a uma tela disponível."
                      />
                    }
                  />
                </Routes>
                </Suspense>
              </main>
            </div>
          </div>
        </CatalogProvider>
      </HashRouter>
    </AuthProvider>
  );
}
