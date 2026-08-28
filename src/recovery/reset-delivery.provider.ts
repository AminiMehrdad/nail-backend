export const RESET_DELIVERY = 'RESET_DELIVERY';
export interface ResetDeliveryProvider {
  send(phoneNumber: string, code: string): Promise<void>;
}
export class DevelopmentResetDeliveryProvider implements ResetDeliveryProvider {
  async send(_phoneNumber: string, _code: string): Promise<void> {
    void _phoneNumber;
    void _code;
    return Promise.resolve();
  }
}
