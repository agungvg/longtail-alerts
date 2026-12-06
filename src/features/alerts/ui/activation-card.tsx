// "Sign to activate alerts" — the wallet flow that binds an alert set to a
// wallet. The signed message is stored on-device as the activation proof;
// alerts can only be created while the connected wallet matches it.
import { useStore } from '@nanostores/react'
import { useMutation } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useToast } from 'heroui-native/toast'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'

import { activationAtom, setActivation } from '@/features/alerts/data-access/alerts-store'
import { executeWalletSignMessage } from '@/features/wallet/util/execute-wallet-sign-message'
import { formatError } from '@/features/wallet/util/format-error'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'
import { shortAddress, timeAgo } from '@/features/alerts/util/format'

export function ActivationCard() {
  const wallet = useMobileWallet()
  const { account, connect, signMessages } = wallet
  const activation = useStore(activationAtom)
  const { toast } = useToast()

  const address = account ? String(account.address) : null
  const isActivated = Boolean(activation && address && activation.walletAddress === address)

  const { isPending, mutateAsync } = useMutation({
    mutationFn: async () => {
      if (!address) {
        throw new Error('Connect a wallet first.')
      }
      const text = `LongTail Alerts activation\nWallet: ${address}\n${new Date().toISOString()}`
      const signature = await executeWalletSignMessage({ signMessages, text })
      return { signature, signedAt: new Date().toISOString(), walletAddress: address }
    },
    onSuccess: (result) => {
      setActivation(result)
      toast.show({
        description: 'Alerts are now tied to this wallet. You can create alerts below.',
        label: 'Alerts activated',
        placement: 'bottom',
        variant: 'success',
      })
    },
    onError: (error) => {
      toast.show({
        description: formatError(error),
        duration: 'persistent',
        label: 'Activation failed',
        placement: 'bottom',
        variant: 'danger',
      })
    },
  })

  if (!account) {
    return (
      <Card className="w-full p-4">
        <Card.Body className="gap-3">
          <Card.Title className="text-lg font-bold">Connect your wallet to start</Card.Title>
          <Card.Description className="leading-relaxed">
            Alerts are tied to your wallet. Connect with Mobile Wallet Adapter, then sign once to activate them. No
            funds ever move — alerts are read-only.
          </Card.Description>
          <WalletUiConnectButton connect={connect}>Connect Wallet</WalletUiConnectButton>
        </Card.Body>
      </Card>
    )
  }

  if (!isActivated) {
    return (
      <Card className="w-full p-4">
        <Card.Body className="gap-3">
          <Card.Title className="text-lg font-bold">Sign to activate alerts</Card.Title>
          <Card.Description className="leading-relaxed">
            Connected as {shortAddress(address ?? '')}. Sign a message once to prove this wallet owns the alerts — the
            signature stays on this device.
          </Card.Description>
          <Button isDisabled={isPending} onPress={() => void mutateAsync()}>
            {isPending ? 'Waiting for signature…' : 'Sign to activate alerts'}
          </Button>
        </Card.Body>
      </Card>
    )
  }

  return (
    <Card className="w-full p-4">
      <Card.Body className="gap-2">
        <Card.Title className="text-lg font-bold">Alerts active</Card.Title>
        <Card.Description className="leading-relaxed">
          Wallet {shortAddress(activation?.walletAddress ?? '')} · signed{' '}
          {activation ? timeAgo(activation.signedAt) : ''}
        </Card.Description>
        <Button
          variant="outline"
          onPress={() => {
            setActivation(null)
            toast.show({
              description: 'Alerts are paused until you sign again.',
              label: 'Deactivated',
              placement: 'bottom',
            })
          }}
        >
          Deactivate
        </Button>
      </Card.Body>
    </Card>
  )
}
